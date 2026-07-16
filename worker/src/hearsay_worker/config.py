"""Environment / configuration.

Env is read lazily (never at import time) so every module imports cleanly with no env
set — the test suite depends on this. ``load_dotenv()`` is called on first access so a
local ``worker/.env`` is picked up when actually running the CLI.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache

from dotenv import load_dotenv

_DOTENV_LOADED = False


def _ensure_dotenv() -> None:
    global _DOTENV_LOADED
    if not _DOTENV_LOADED:
        # Loads worker/.env if present; does nothing (and never errors) otherwise.
        load_dotenv()
        _DOTENV_LOADED = True


class ConfigError(RuntimeError):
    """Raised when a required environment variable is missing."""


@dataclass(frozen=True)
class Settings:
    supabase_url: str
    supabase_service_role_key: str
    youtube_api_key: str | None
    groq_api_key: str | None
    asr_engine: str  # "groq" | "sensevoice"


def _get(name: str, *, required: bool = False, default: str | None = None) -> str | None:
    _ensure_dotenv()
    value = os.environ.get(name, default)
    if required and not value:
        raise ConfigError(
            f"Missing required environment variable {name!r}. "
            f"Copy worker/.env.example to worker/.env and fill it in."
        )
    return value


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Full settings, requiring the Supabase credentials the worker cannot run without."""
    engine = (_get("ASR_ENGINE", default="groq") or "groq").lower()
    if engine not in ("groq", "sensevoice"):
        raise ConfigError(f"ASR_ENGINE must be 'groq' or 'sensevoice', got {engine!r}")
    return Settings(
        supabase_url=_get("SUPABASE_URL", required=True),
        supabase_service_role_key=_get("SUPABASE_SERVICE_ROLE_KEY", required=True),
        youtube_api_key=_get("YOUTUBE_API_KEY"),
        groq_api_key=_get("GROQ_API_KEY"),
        asr_engine=engine,
    )


def require_youtube_api_key() -> str:
    key = _get("YOUTUBE_API_KEY", required=True)
    return key  # type: ignore[return-value]


def require_groq_api_key() -> str:
    key = _get("GROQ_API_KEY", required=True)
    return key  # type: ignore[return-value]
