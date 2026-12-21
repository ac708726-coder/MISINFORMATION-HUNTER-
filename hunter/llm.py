"""One way to call any model, so providers can be swapped in .env."""

import json
import time
from collections import Counter
from typing import TypeVar

import httpx
from pydantic import BaseModel

from . import config

T = TypeVar("T", bound=BaseModel)

LONGEST_WAIT = 60  # seconds; a longer wait means the daily limit, so stop instead
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"


# Requests and tokens used since Python started, for each model.
usage: Counter = Counter()


class UsageLimitReached(RuntimeError):
    """The provider refused the call because a usage limit was reached."""


def ask(choice: config.ModelChoice, system: str, user: str, answer: type[T]) -> T:
    """Ask a model a question and get back a checked `answer` object."""
    schema = json.dumps(answer.model_json_schema())
    messages = [
        {"role": "system", "content": f"{system}\n\nReply only with JSON matching this schema:\n{schema}"},
        {"role": "user", "content": user},
    ]
    if choice.provider == "groq":
        text = _groq(choice.model, messages, answer.model_json_schema())
    elif choice.provider == "ollama":
        text = _ollama(choice.model, messages, answer.model_json_schema())
    else:
        raise ValueError(f"Unknown provider: {choice.provider}")
    return answer.model_validate_json(text)


def strict_schema(node):
    """Make a schema fit Groq's strict mode: every field required, no extra fields."""
    if isinstance(node, list):
        return [strict_schema(item) for item in node]
    if not isinstance(node, dict):
        return node
    fixed = {key: strict_schema(value) for key, value in node.items() if key != "default"}
    if node.get("type") == "object" and "properties" in node:
        fixed["required"] = list(node["properties"])
        fixed["additionalProperties"] = False
    return fixed


def _groq(model: str, messages: list[dict], schema: dict) -> str:
    answer_format = {
        "type": "json_schema",
        "json_schema": {"name": "answer", "strict": True, "schema": strict_schema(schema)},
    }
    for attempt in range(4):
        reply = httpx.post(
            GROQ_URL,
            headers={"Authorization": f"Bearer {config.require_key('GROQ_API_KEY')}"},
            json={"model": model, "messages": messages, "response_format": answer_format},
            timeout=120,
        )
        if reply.status_code == 400 and "json_validate_failed" in reply.text and attempt < 3:
            continue  # the model wrote badly formed JSON; asking again usually works
        if reply.status_code != 429:
            break
        wait = float(reply.headers.get("retry-after", LONGEST_WAIT + 1))
        if wait > LONGEST_WAIT or attempt == 3:
            raise UsageLimitReached(f"Groq's usage limit was reached. Try again in {wait:.0f} seconds.")
        time.sleep(wait + 1)
    if reply.is_error:
        raise RuntimeError(f"Groq returned error {reply.status_code}: {reply.text[:300]}")
    data = reply.json()
    usage[f"{model} requests"] += 1
    usage[f"{model} tokens"] += data.get("usage", {}).get("total_tokens", 0)
    return data["choices"][0]["message"]["content"]


def _ollama(model: str, messages: list[dict], schema: dict) -> str:
    reply = httpx.post(
        f"{config.OLLAMA_URL}/api/chat",
        json={"model": model, "messages": messages, "format": schema, "stream": False},
        timeout=300,
    )
    reply.raise_for_status()
    return reply.json()["message"]["content"]
