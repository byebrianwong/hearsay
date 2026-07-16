"""Every module must import with no env vars and no network (lazy clients).

This guards the contract that lets the whole suite run offline: config/db/asr/etc. must not
read env or construct clients at import time.
"""

import importlib

import pytest

MODULES = [
    "hearsay_worker",
    "hearsay_worker.config",
    "hearsay_worker.normalize",
    "hearsay_worker.tokenize",
    "hearsay_worker.segmenter",
    "hearsay_worker.cantonese",
    "hearsay_worker.db",
    "hearsay_worker.youtube",
    "hearsay_worker.transcripts",
    "hearsay_worker.pipeline",
    "hearsay_worker.deepen",
    "hearsay_worker.jobs",
    "hearsay_worker.seeds",
    "hearsay_worker.cli",
    "hearsay_worker.asr",
    "hearsay_worker.asr.groq",
    "hearsay_worker.asr.sensevoice",
]


@pytest.mark.parametrize("name", MODULES)
def test_module_imports_without_env(name, monkeypatch):
    for var in (
        "SUPABASE_URL",
        "SUPABASE_SERVICE_ROLE_KEY",
        "YOUTUBE_API_KEY",
        "GROQ_API_KEY",
        "ASR_ENGINE",
    ):
        monkeypatch.delenv(var, raising=False)
    assert importlib.import_module(name)


def test_get_settings_errors_clearly_without_env(monkeypatch):
    from hearsay_worker.config import ConfigError, get_settings

    get_settings.cache_clear()
    for var in ("SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"):
        monkeypatch.delenv(var, raising=False)
    # Also neutralize a real .env so this test is hermetic on the owner's machine.
    monkeypatch.setattr("hearsay_worker.config._ensure_dotenv", lambda: None)
    with pytest.raises(ConfigError):
        get_settings()
    get_settings.cache_clear()
