"""Settings, read from .env in the project folder."""

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")


@dataclass(frozen=True)
class ModelChoice:
    provider: str
    model: str


# The strong model argues and judges. The local one does the bulk reading.
JUDGE = ModelChoice(
    os.getenv("JUDGE_PROVIDER", "groq"),
    os.getenv("JUDGE_MODEL", "openai/gpt-oss-120b"),
)
READER = ModelChoice(
    os.getenv("READER_PROVIDER", "ollama"),
    os.getenv("READER_MODEL", "qwen3.5:9b"),
)

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434").rstrip("/")
MAX_ROUNDS = int(os.getenv("MAX_ROUNDS", "3"))  # searches for one claim
MAX_CLAIMS = int(os.getenv("MAX_CLAIMS", "3"))  # claims checked from one post

DATABASE_URL = os.getenv("DATABASE_URL", "").strip()  # empty: keep checks as files

# For the public website. PUBLIC_SITE=1 switches on the visitor limits and the key check.
PUBLIC_SITE = os.getenv("PUBLIC_SITE", "").strip() == "1"
SITE_KEY = os.getenv("SITE_KEY", "").strip()  # shared by the website and the checking service
CHECKS_PER_VISITOR = int(os.getenv("CHECKS_PER_VISITOR", "3"))  # a day
CHECKS_PER_DAY = int(os.getenv("CHECKS_PER_DAY", "12"))  # for everyone together, to stay in the free AI limit


def require_key(name: str) -> str:
    """Return a key from .env, or explain how to add it."""
    value = os.getenv(name, "").strip()
    if not value:
        raise RuntimeError(f"{name} is missing. Add it to the .env file, then restart the notebook.")
    return value
