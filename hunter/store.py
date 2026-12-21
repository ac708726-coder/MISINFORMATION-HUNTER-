"""Where checks are kept: PostgreSQL if DATABASE_URL is set, otherwise files in data/cases.

To see or remove checks:
    python -m hunter.store list
    python -m hunter.store remove <id>
"""

import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from threading import Lock

from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

from . import config
from .schemas import CaseFile

FOLDER = config.ROOT / "data" / "cases"
DAY = timedelta(days=1)
KEEP_UNFINISHED = timedelta(days=30)

TABLES = """
CREATE TABLE IF NOT EXISTS checks (
    id text PRIMARY KEY,
    contents jsonb NOT NULL,
    listed boolean NOT NULL,  -- finished, with at least one verdict
    finished boolean NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS checks_listed ON checks (updated_at DESC) WHERE listed;
CREATE TABLE IF NOT EXISTS starts (
    visitor text NOT NULL,  -- a scrambled code, never the address itself
    started_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS starts_time ON starts (started_at);
"""


def _listed(case: CaseFile) -> bool:
    return bool(case.checked_on and case.rulings)


def _refusal(by_visitor: int, by_all: int) -> str | None:
    if by_visitor >= config.CHECKS_PER_VISITOR:
        return f"You can start {config.CHECKS_PER_VISITOR} checks a day, and you've used them. Please come back tomorrow."
    if by_all >= config.CHECKS_PER_DAY:
        return "This site has used up its checks for today. Please come back tomorrow, or read the past checks."
    return None


class Files:
    """For your own PC. Limits are kept in memory."""

    def __init__(self, folder: Path):
        self.folder = folder
        self.starts: list[tuple[str, datetime]] = []
        self.lock = Lock()

    def _path(self, check_id: str) -> Path:
        return self.folder / f"{check_id}.json"

    def read(self, check_id: str) -> CaseFile | None:
        path = self._path(check_id)
        return CaseFile.model_validate_json(path.read_text(encoding="utf-8")) if path.exists() else None

    def write(self, check_id: str, case: CaseFile) -> None:
        self.folder.mkdir(parents=True, exist_ok=True)
        part = self._path(check_id).with_suffix(".part")
        part.write_text(case.model_dump_json(indent=2), encoding="utf-8")
        part.replace(self._path(check_id))  # so nobody reads a half-written file

    def listed(self, most: int = 100) -> list[tuple[str, CaseFile]]:
        """Finished checks with a verdict, newest first."""
        paths = sorted(self.folder.glob("*.json"), key=lambda p: -p.stat().st_mtime)
        cases = ((p.stem, self.read(p.stem)) for p in paths)
        return [(name, case) for name, case in cases if case and _listed(case)][:most]

    def remove(self, check_id: str) -> bool:
        found = self._path(check_id).exists()
        self._path(check_id).unlink(missing_ok=True)
        return found

    def allow_start(self, visitor: str) -> str | None:
        """Count a new check, or say why it isn't allowed."""
        with self.lock:
            since = datetime.now(timezone.utc) - DAY
            self.starts = [s for s in self.starts if s[1] > since]
            problem = _refusal(sum(v == visitor for v, _ in self.starts), len(self.starts))
            if not problem:
                self.starts.append((visitor, datetime.now(timezone.utc)))
            return problem


class Postgres:
    def __init__(self, url: str):
        self.pool = ConnectionPool(
            url, min_size=0, max_size=5, timeout=15, max_idle=120, open=True, check=ConnectionPool.check_connection,
            # Unprepared statements also work through a connection pooler such as Neon's.
            kwargs={"prepare_threshold": None, "connect_timeout": 15},
        )
        self.recent: tuple[float, list] | None = None  # the list of finished checks, kept for a minute
        with self.pool.connection() as db:
            db.execute("SELECT pg_advisory_xact_lock(7261)")  # two servers starting together take turns
            db.execute(TABLES)
            db.execute("DELETE FROM checks WHERE NOT finished AND updated_at < now() - %s", [KEEP_UNFINISHED])

    def read(self, check_id: str) -> CaseFile | None:
        with self.pool.connection() as db:
            row = db.execute("SELECT contents FROM checks WHERE id = %s", [check_id]).fetchone()
        return CaseFile.model_validate(row[0]) if row else None

    def write(self, check_id: str, case: CaseFile) -> None:
        with self.pool.connection() as db:
            db.execute(
                """INSERT INTO checks (id, contents, listed, finished) VALUES (%s, %s, %s, %s)
                   ON CONFLICT (id) DO UPDATE SET contents = EXCLUDED.contents, listed = EXCLUDED.listed,
                       finished = EXCLUDED.finished, updated_at = now()""",
                [check_id, Jsonb(_storable(case.model_dump(mode="json"))), _listed(case), case.checked_on is not None],
            )
        if case.checked_on:
            self.recent = None

    def listed(self, most: int = 100) -> list[tuple[str, CaseFile]]:
        if self.recent and time.monotonic() - self.recent[0] < 60:
            return self.recent[1]
        with self.pool.connection() as db:
            rows = db.execute("SELECT id, contents FROM checks WHERE listed ORDER BY updated_at DESC LIMIT %s", [most]).fetchall()
        self.recent = (time.monotonic(), [(name, CaseFile.model_validate(contents)) for name, contents in rows])
        return self.recent[1]

    def remove(self, check_id: str) -> bool:
        with self.pool.connection() as db:
            return db.execute("DELETE FROM checks WHERE id = %s", [check_id]).rowcount > 0

    def allow_start(self, visitor: str) -> str | None:
        with self.pool.connection() as db:
            db.execute("SELECT pg_advisory_xact_lock(7262)")  # count one at a time, so nobody slips past the limit
            db.execute("DELETE FROM starts WHERE started_at < now() - %s", [DAY])
            counts = db.execute("SELECT count(*) FILTER (WHERE visitor = %s), count(*) FROM starts", [visitor]).fetchone()
            problem = _refusal(*counts)
            if not problem:
                db.execute("INSERT INTO starts (visitor) VALUES (%s)", [visitor])
            return problem


def _storable(value):
    """Web pages can contain characters PostgreSQL refuses to store. Drop them."""
    if isinstance(value, str):
        return value.replace("\x00", "").encode("utf-8", "ignore").decode("utf-8")
    if isinstance(value, list):
        return [_storable(v) for v in value]
    if isinstance(value, dict):
        return {k: _storable(v) for k, v in value.items()}
    return value


_store: Files | Postgres | None = None
_opening = Lock()


def store() -> Files | Postgres:
    """The one store this program uses, opened the first time it's needed."""
    global _store
    with _opening:
        if _store is None:
            _store = Postgres(config.DATABASE_URL) if config.DATABASE_URL else Files(FOLDER)
        return _store


if __name__ == "__main__":
    match sys.argv[1:]:
        case ["list"]:
            for name, case in store().listed():
                print(name, case.submitted_text[:90].replace("\n", " "))
        case ["remove", check_id]:
            print("Removed." if store().remove(check_id) else "There is no check with that id.")
        case _:
            print(__doc__)
