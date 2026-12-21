import time

import pytest
from fastapi.testclient import TestClient

from api import main
from hunter import store, workflow
from hunter.schemas import CaseFile


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setattr(store, "_store", store.Files(tmp_path))
    monkeypatch.setattr(main, "jobs", {})
    return TestClient(main.app)


def finish(client, check_id):
    for _ in range(100):
        view = client.get(f"/api/checks/{check_id}").json()
        if view["state"] in main.ENDED:
            return view
        time.sleep(0.02)
    raise AssertionError("the check did not end")


def fake_check(**result):
    def investigate(text, report):
        report("Splitting the post into claims")
        case = CaseFile(submitted_text=text, **result)
        workflow.save(case)
        return case

    return investigate


RULED = dict(claims=[{"id": "C1", "text": "A claim"}], rulings=[{"claim_id": "C1", "verdict": "true", "reason": "r"}], checked_on="2026-12-22")


def test_a_check_runs_and_is_listed(client, monkeypatch):
    monkeypatch.setattr(workflow, "investigate", fake_check(**RULED))
    check_id = client.post("/api/checks", json={"text": "A claim"}).json()["id"]
    view = finish(client, check_id)
    assert view["state"] == "done" and view["log"] and not view["sample"]
    first = client.get("/api/checks").json()[0]
    assert first["id"] == check_id and first["claims"][0]["verdict"] == "true"


def test_events_end_when_the_check_does(client, monkeypatch):
    monkeypatch.setattr(workflow, "investigate", fake_check(**RULED))
    check_id = client.post("/api/checks", json={"text": "A claim"}).json()["id"]
    body = client.get(f"/api/checks/{check_id}/events").text
    assert body.startswith("data: ") and '"state": "done"' in body


def test_a_daily_limit_pauses_and_can_resume(client, monkeypatch):
    monkeypatch.setattr(workflow, "investigate", fake_check(stopped="Limit reached."))
    check_id = client.post("/api/checks", json={"text": "A claim"}).json()["id"]
    assert finish(client, check_id)["message"] == "Limit reached."
    monkeypatch.setattr(workflow, "investigate", fake_check(**RULED))
    assert client.post(f"/api/checks/{check_id}/resume").status_code == 202
    assert finish(client, check_id)["state"] == "done"


def test_errors_are_not_shown_to_visitors(client, monkeypatch):
    def broken(text, report):
        raise RuntimeError("secret detail")

    monkeypatch.setattr(workflow, "investigate", broken)
    view = finish(client, client.post("/api/checks", json={"text": "A claim"}).json()["id"])
    assert view["state"] == "failed" and "secret" not in view["message"]


@pytest.mark.parametrize("text", ["", "   ", "x" * 1001])
def test_bad_text_is_refused(client, text):
    assert client.post("/api/checks", json={"text": text}).status_code == 422


@pytest.mark.parametrize("check_id", ["nope", "..%2F..%2F.env", "UPPER"])
def test_unknown_addresses_give_404(client, check_id):
    assert client.get(f"/api/checks/{check_id}").status_code == 404


def test_samples_are_labelled_and_cannot_run(client):
    samples = client.get("/api/checks").json()
    assert len(samples) == 4 and all(s["sample"] for s in samples)
    assert client.post(f"/api/checks/{samples[0]['id']}/resume").status_code == 409
