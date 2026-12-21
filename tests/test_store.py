"""Runs on files, and on PostgreSQL too when TEST_DATABASE_URL is set. That database is emptied, so never use a real one."""

import os
from concurrent.futures import ThreadPoolExecutor

import pytest

from hunter import config, store
from hunter.schemas import CaseFile

TEST_DB = os.getenv("TEST_DATABASE_URL")
DONE = dict(claims=[{"id": "C1", "text": "A claim"}], rulings=[{"claim_id": "C1", "verdict": "true", "reason": "r"}], checked_on="2026-12-22")


@pytest.fixture(params=["files", pytest.param("postgres", marks=pytest.mark.skipif(not TEST_DB, reason="TEST_DATABASE_URL is not set"))])
def kept(request, tmp_path):
    if request.param == "files":
        yield store.Files(tmp_path)
        return
    db = store.Postgres(TEST_DB)
    with db.pool.connection() as connection:
        connection.execute("TRUNCATE checks, starts")
    yield db
    db.pool.close()


def test_a_case_comes_back_the_same(kept):
    case = CaseFile(submitted_text="गर्म पानी '; DROP TABLE checks; --", **DONE)
    assert kept.read("a") is None
    kept.write("a", case)
    assert kept.read("a") == case


def test_only_finished_verdicts_are_listed(kept):
    kept.write("half", CaseFile(submitted_text="half"))
    kept.write("opinion", CaseFile(submitted_text="opinion", checked_on="2026-12-22"))
    kept.write("done", CaseFile(submitted_text="done", **DONE))
    assert [name for name, _ in kept.listed()] == ["done"]


def test_a_removed_check_is_gone(kept):
    kept.write("a", CaseFile(submitted_text="a", **DONE))
    assert kept.remove("a") and kept.read("a") is None and not kept.remove("a")


def test_text_the_database_refuses_is_cleaned(kept):
    kept.write("a", CaseFile(submitted_text="a\x00b", **DONE))
    assert kept.read("a").submitted_text in ("ab", "a\x00b")


def test_limits_hold_when_many_ask_at_once(kept, monkeypatch):
    monkeypatch.setattr(config, "CHECKS_PER_VISITOR", 3)
    monkeypatch.setattr(config, "CHECKS_PER_DAY", 5)
    with ThreadPoolExecutor(20) as pool:
        answers = list(pool.map(kept.allow_start, ["one"] * 20))
    assert answers.count(None) == 3 and "3 checks a day" in next(a for a in answers if a)
    assert [kept.allow_start(v) for v in ("two", "three")] == [None, None]
    assert "used up" in kept.allow_start("four")
