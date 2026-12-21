import httpx
import pytest

from hunter import llm
from hunter.llm import strict_schema
from hunter.schemas import CaseFile, Ruling


def test_every_field_is_required_and_extras_are_refused():
    schema = strict_schema(Ruling.model_json_schema())
    assert set(schema["required"]) == {"claim_id", "verdict", "reason", "cites", "missing"}
    assert schema["additionalProperties"] is False


def test_nested_objects_are_strict_too():
    schema = strict_schema(CaseFile.model_json_schema())
    assert all(d["additionalProperties"] is False for d in schema["$defs"].values() if d["type"] == "object")


def fake_groq(monkeypatch, replies):
    waits = []
    monkeypatch.setenv("GROQ_API_KEY", "test")
    monkeypatch.setattr(llm.httpx, "post", lambda *a, **k: replies.pop(0))
    monkeypatch.setattr(llm.time, "sleep", waits.append)
    return waits


def test_short_limit_waits_then_retries(monkeypatch):
    ok = httpx.Response(200, json={"choices": [{"message": {"content": "{}"}}]})
    waits = fake_groq(monkeypatch, [httpx.Response(429, headers={"retry-after": "6"}), ok])
    assert llm._groq("m", [], {}) == "{}"
    assert waits == [7]


def test_daily_limit_stops_at_once(monkeypatch):
    waits = fake_groq(monkeypatch, [httpx.Response(429, headers={"retry-after": "3600"})])
    with pytest.raises(llm.UsageLimitReached):
        llm._groq("m", [], {})
    assert waits == []


def test_bad_json_is_asked_again(monkeypatch):
    bad = httpx.Response(400, json={"error": {"code": "json_validate_failed"}})
    ok = httpx.Response(200, json={"choices": [{"message": {"content": "{}"}}]})
    fake_groq(monkeypatch, [bad, ok])
    assert llm._groq("m", [], {}) == "{}"


def test_bad_json_every_time_raises_an_error(monkeypatch):
    bad = httpx.Response(400, json={"error": {"code": "json_validate_failed"}})
    fake_groq(monkeypatch, [bad] * 4)
    with pytest.raises(RuntimeError, match="400"):
        llm._groq("m", [], {})
