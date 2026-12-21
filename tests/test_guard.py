import pytest
from fastapi.testclient import TestClient

from api import guard, main
from hunter import config, store
from hunter.schemas import CaseFile

KEY = "k" * 40


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setattr(store, "_store", store.Files(tmp_path))
    monkeypatch.setattr(main, "jobs", {})
    monkeypatch.setattr(main.worker, "submit", lambda run, check_id, job: setattr(job, "state", "done"))
    monkeypatch.setattr(config, "PUBLIC_SITE", True)
    monkeypatch.setattr(config, "SITE_KEY", KEY)
    monkeypatch.setattr(config, "CHECKS_PER_VISITOR", 2)
    monkeypatch.setattr(config, "CHECKS_PER_DAY", 3)
    return TestClient(main.app)


def post(client, text, visitor="1.1.1.1", key=KEY):
    return client.post("/api/checks", json={"text": text}, headers={"x-site-key": key, "x-visitor": visitor})


def test_only_our_website_gets_in(client):
    assert post(client, "a", key="wrong").status_code == 403
    assert client.get("/api/checks").status_code == 403
    assert client.get("/health").status_code == 200


def test_each_visitor_and_the_whole_site_have_a_limit(client):
    assert [post(client, t).status_code for t in "abc"] == [202, 202, 429]
    assert post(client, "d", "2.2.2.2").status_code == 202
    reply = post(client, "e", "3.3.3.3")
    assert reply.status_code == 429 and "used up" in reply.json()["detail"]


def test_a_saved_answer_costs_nothing(client):
    text = "done"
    main.workflow.save(CaseFile(submitted_text=text, checked_on=main.workflow.date.today()))
    assert all(post(client, text).status_code == 202 for _ in range(5))


def test_a_flood_of_requests_is_stopped(client):
    get = lambda who: client.get("/api/checks/sample-1-darkness", headers={"x-site-key": KEY, "x-visitor": who}).status_code
    codes = [get("9.9.9.9") for _ in range(guard.REQUESTS_PER_MINUTE + 5)]
    assert codes.count(200) == guard.REQUESTS_PER_MINUTE and codes[-1] == 429 and get("8.8.8.8") == 200


def test_a_huge_body_is_refused(client):
    assert post(client, "x" * 50_000).status_code == 413
    pieces = (b"x" * 5000 for _ in range(100))  # sent without saying how long it is
    assert client.post("/api/checks", content=pieces, headers={"x-site-key": KEY}).status_code == 413


@pytest.mark.parametrize("text", ["call 98765 43210 now", "+91 98765-43210", "write to a.b@example.com", "555-123-4567"])
def test_personal_details_are_refused(client, text):
    assert post(client, text).status_code == 422


@pytest.mark.parametrize("text", ["8,200,000,000 people in 2026", "Covid began 2019-12-31", "Pi is 3.1415926535", "Rs 5000000 in 24 hours"])
def test_ordinary_numbers_are_allowed(text):
    assert not guard.personal_details(text)


@pytest.mark.parametrize("body", [b'{"text":"\\ud800"}', b'{"text":"\\u0000"}', b"[" * 5000, b"\xff\xfe", b"null"])
def test_broken_text_never_crashes_it(client, body):
    reply = client.post("/api/checks", content=body, headers={"x-site-key": KEY, "content-type": "application/json"})
    assert reply.status_code in (400, 422)


def test_a_removed_check_disappears(client):
    check_id = post(client, "remove me").json()["id"]
    store.store().remove(check_id)
    assert client.get(f"/api/checks/{check_id}", headers={"x-site-key": KEY}).status_code == 404


def test_addresses_are_never_kept():
    assert "1.1.1.1" not in guard.visitor_code("1.1.1.1")
    assert guard.visitor_code("2001:db8::1") == guard.visitor_code("2001:db8::ffff") != guard.visitor_code("2001:db8:1::1")


@pytest.mark.parametrize("key, url", [("short", "postgresql://u@h/d?sslmode=require"), (KEY, ""), (KEY, "postgresql://u@h/d")])
def test_an_unsafe_public_site_will_not_start(client, monkeypatch, key, url):
    monkeypatch.setattr(config, "SITE_KEY", key)
    monkeypatch.setattr(config, "DATABASE_URL", url)
    with pytest.raises(RuntimeError):
        guard.check_settings()
