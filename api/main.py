"""The website's server: starts checks, streams their progress and lists finished ones."""

import asyncio
import json
import logging
import re
from collections import Counter
from collections.abc import AsyncIterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from pathlib import Path
from threading import Lock

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from hunter import config, workflow
from hunter.schemas import CaseFile
from hunter.store import store

from .guard import Guard, check_settings, personal_details

SAMPLES = {
    path.stem: CaseFile.model_validate_json(path.read_text(encoding="utf-8"))
    for path in sorted((Path(__file__).parent / "samples").glob("*.json"))
}
LONGEST_POST = 1000
LONGEST_QUEUE = 5
MOST_WATCHERS = 100  # open progress connections, for everyone together
WATCHERS_EACH = 6
LONGEST_WATCH = 15 * 60  # seconds; the browser reconnects by itself
REMEMBERED_JOBS = 200
ENDED = {"done", "paused", "failed"}

log = logging.getLogger("hunter.api")


@asynccontextmanager
async def lifespan(_: FastAPI):
    check_settings()
    await asyncio.to_thread(store)  # a wrong DATABASE_URL shows up now, not at the first visit
    yield


app = FastAPI(title="Misinformation Hunter", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
app.add_middleware(Guard)


@app.exception_handler(RequestValidationError)
async def unreadable(_: Request, __: RequestValidationError) -> JSONResponse:
    """The built-in reply repeats what was sent, which crashes on broken characters."""
    return JSONResponse({"detail": f"We couldn't read that. Send plain text of up to {LONGEST_POST} characters."}, 422)


# One check at a time: the free AI plan allows few requests a minute.
worker = ThreadPoolExecutor(max_workers=1)


@dataclass
class Job:
    text: str
    state: str = "queued"
    log: list[str] = field(default_factory=list)
    message: str | None = None


jobs: dict[str, Job] = {}
starting = Lock()
watchers: Counter = Counter()


class NewCheck(BaseModel):
    text: str = Field(max_length=LONGEST_POST)


def _run(check_id: str, job: Job) -> None:
    job.state = "running"
    try:
        case = workflow.investigate(job.text, report=job.log.append)
        job.state, job.message = ("paused", case.stopped) if case.stopped else ("done", None)
    except Exception:
        log.exception("Check %s failed", check_id)
        job.message = "Something went wrong while checking this. What we found so far is saved, so you can try again."
        job.state = "failed"


def _start(text: str, visitor: str) -> str:
    check_id = workflow.check_id(text)
    with starting:  # one at a time, so two clicks can't start the same check twice
        active = jobs.get(check_id)
        if active and active.state not in ENDED:
            return check_id
        saved = workflow.load(text)
        if saved and saved.checked_on:
            return check_id
        if sum(job.state not in ENDED for job in jobs.values()) >= LONGEST_QUEUE:
            raise HTTPException(429, "Several checks are already waiting. Please try again in a few minutes.")
        if config.PUBLIC_SITE and (problem := store().allow_start(visitor)):
            raise HTTPException(429, problem)
        if not store().read(check_id):
            workflow.save(CaseFile(submitted_text=text))  # so its page survives a restart
        for old in [i for i, job in jobs.items() if job.state in ENDED][:-REMEMBERED_JOBS]:
            del jobs[old]
        jobs.pop(check_id, None)
        jobs[check_id] = Job(text)
        worker.submit(_run, check_id, jobs[check_id])
    return check_id


def _read(check_id: str) -> tuple[CaseFile | None, bool]:
    """Return the saved case, and whether it is a sample."""
    if not re.fullmatch(r"[a-z0-9-]{1,40}", check_id):
        return None, False
    if check_id in SAMPLES:
        return SAMPLES[check_id], True
    return store().read(check_id), False


def _view(check_id: str) -> dict:
    job = jobs.get(check_id)
    if job:  # note these before reading, so a check that ends right now isn't shown as done without its verdict
        state, message, lines = job.state, job.message, list(job.log)
    case, sample = _read(check_id)
    if not case and (not job or job.state in ENDED):  # never existed, or was removed
        raise HTTPException(404, "There is no check at this address.")
    if not job:
        lines = []
        if case.checked_on:
            state, message = "done", None
        else:
            state, message = "paused", case.stopped or "This check stopped before it finished."
    return {
        "id": check_id,
        "state": state,
        "message": message,
        "sample": sample,
        "log": lines,
        "text": case.submitted_text if case else job.text,
        "case": case.model_dump(mode="json") if case else None,
    }


@app.get("/health")
def health() -> dict:
    return {"ok": True}


@app.post("/api/checks", status_code=202)
def create_check(new: NewCheck, request: Request) -> dict:
    # Broken characters can't be saved, so drop them first.
    text = new.text.replace("\x00", "").encode("utf-8", "ignore").decode("utf-8").strip()
    if not text:
        raise HTTPException(422, "Paste or type something to check first.")
    if personal_details(text):
        raise HTTPException(422, "Checks are public, so please take out any phone numbers and email addresses first.")
    return {"id": _start(text, request.state.visitor)}


@app.post("/api/checks/{check_id}/resume", status_code=202)
def resume_check(check_id: str, request: Request) -> dict:
    view = _view(check_id)
    if view["sample"]:
        raise HTTPException(409, "Samples can't be run again.")
    return {"id": _start(view["text"], request.state.visitor)}


@app.get("/api/checks")
def list_checks() -> list[dict]:
    """Finished checks, newest first, then the samples."""
    found = [(name, case, False) for name, case in store().listed()]
    found += [(name, case, True) for name, case in SAMPLES.items()]
    return [_summary(*item) for item in found]


def _summary(check_id: str, case: CaseFile, sample: bool) -> dict:
    verdicts = {r.claim_id: r for r in case.rulings}
    return {
        "id": check_id,
        "sample": sample,
        "checked_on": case.checked_on.isoformat(),
        "sources": len({e.url for e in case.evidence}),
        "claims": [
            {"text": c.text, "verdict": verdicts[c.id].verdict.value, "reason": verdicts[c.id].reason}
            for c in case.claims
        ],
    }


@app.get("/api/checks/{check_id}")
def read_check(check_id: str) -> dict:
    return _view(check_id)


@app.get("/api/checks/{check_id}/events")
async def stream_check(check_id: str, request: Request) -> StreamingResponse:
    """Send the whole check each time it changes, until it ends."""
    await asyncio.to_thread(_view, check_id)
    visitor = request.state.visitor
    if watchers.total() >= MOST_WATCHERS or (config.PUBLIC_SITE and watchers[visitor] >= WATCHERS_EACH):
        raise HTTPException(429, "Too many pages are open. Close some and refresh this one.")

    async def events() -> AsyncIterator[str]:
        watchers[visitor] += 1
        try:
            last, quiet = None, 0
            for _ in range(LONGEST_WATCH * 2):
                if await request.is_disconnected():
                    return
                job = jobs.get(check_id)
                now = (job.state, len(job.log)) if job else None
                if last is None or now != last[0]:  # only read the database when something has happened
                    view = await asyncio.to_thread(_view, check_id)
                    last, quiet = (now,), 0
                    yield f"data: {json.dumps(view, ensure_ascii=False)}\n\n"
                    if view["state"] in ENDED:
                        return
                elif quiet >= 30:
                    quiet = 0
                    yield ": still here\n\n"
                quiet += 1
                await asyncio.sleep(0.5)
        finally:
            watchers[visitor] -= 1
            if not watchers[visitor]:
                del watchers[visitor]

    return StreamingResponse(events(), media_type="text/event-stream", headers={"Cache-Control": "no-cache, no-transform"})
