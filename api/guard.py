"""What stands between the internet and the checking service."""

import hashlib
import hmac
import ipaddress
import json
import re
import time
from collections import defaultdict, deque

from psycopg.conninfo import conninfo_to_dict

from hunter import config

LARGEST_BODY = 10_000  # bytes; a post is at most 1,000 characters
REQUESTS_PER_MINUTE = 120  # for one visitor
OPEN_PATHS = {"/health"}

EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.\w{2,}")
PHONE = re.compile(
    r"\+\d[\d\s().-]{7,}\d"  # +44 20 7946 0958
    r"|(?<![\d.,])\d{5}[\s-]?\d{5}(?![\d.,]?\d)"  # 98765 43210
    r"|(?<!\d)\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}(?!\d)"  # 555-123-4567
)


def check_settings() -> None:
    """Refuse to run a public site with a protection missing."""
    if not config.PUBLIC_SITE:
        return
    problems = []
    if len(config.SITE_KEY) < 32:
        problems.append("SITE_KEY must be at least 32 characters")
    if not config.DATABASE_URL:
        problems.append("DATABASE_URL is missing")
    else:
        db = conninfo_to_dict(config.DATABASE_URL)
        if db.get("host") not in {"localhost", "127.0.0.1"} and db.get("sslmode") not in {"require", "verify-ca", "verify-full"}:
            problems.append("DATABASE_URL must end with sslmode=require, so the connection is encrypted")
    if problems:
        raise RuntimeError("Not safe to run as a public site: " + "; ".join(problems) + ".")


def visitor_code(address: str) -> str:
    """A scrambled code for a visitor, so their address is never stored."""
    try:
        ip = ipaddress.ip_address(address.strip())
        if ip.version == 6:  # one home connection has a whole block of these
            ip = ipaddress.ip_network(f"{ip}/64", strict=False).network_address
        address = str(ip)
    except ValueError:
        address = "unknown"
    return hmac.new(config.SITE_KEY.encode(), address.encode(), hashlib.sha256).hexdigest()[:32]


def personal_details(text: str) -> bool:
    return bool(EMAIL.search(text) or PHONE.search(text))


class Guard:
    """Checks every request before the rest of the service sees it."""

    def __init__(self, app):
        self.app = app
        self.recent: dict[str, deque] = defaultdict(deque)

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["path"] in OPEN_PATHS:
            return await self.app(scope, receive, send)
        headers = {k.decode("latin-1"): v.decode("latin-1") for k, v in scope["headers"]}
        address = headers.get("x-visitor", "")
        scope.setdefault("state", {})["visitor"] = visitor_code(address)

        if config.PUBLIC_SITE:
            # Only our own website knows the key, so nobody can come in another way or fake an address.
            if not hmac.compare_digest(headers.get("x-site-key", "").encode(), config.SITE_KEY.encode()):
                return await _refuse(send, 403, "Please use the website.")
            if address and self._too_many(scope["state"]["visitor"]):
                return await _refuse(send, 429, "Too many requests. Please wait a minute and try again.")

        if scope["method"] not in {"POST", "PUT", "PATCH"}:
            return await self.app(scope, receive, send)
        body = b""
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            body += message.get("body", b"")
            if len(body) > LARGEST_BODY:
                return await _refuse(send, 413, "That text is too long.")
            if not message.get("more_body"):
                break
        sent = False

        async def replay():
            nonlocal sent
            if sent:
                return await receive()
            sent = True
            return {"type": "http.request", "body": body, "more_body": False}

        await self.app(scope, replay, send)

    def _too_many(self, visitor: str) -> bool:
        now = time.monotonic()
        if len(self.recent) > 5000:
            self.recent = defaultdict(deque, {v: t for v, t in self.recent.items() if t and now - t[-1] < 60})
        times = self.recent[visitor]
        while times and now - times[0] > 60:
            times.popleft()
        if len(times) >= REQUESTS_PER_MINUTE:
            return True
        times.append(now)
        return False


async def _refuse(send, status: int, message: str) -> None:
    body = json.dumps({"detail": message}).encode()
    headers = [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())]
    await send({"type": "http.response.start", "status": status, "headers": headers})
    await send({"type": "http.response.body", "body": body})
