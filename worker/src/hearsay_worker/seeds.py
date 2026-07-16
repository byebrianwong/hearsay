"""Load curated channel seeds (worker/seeds/channels.yaml) into the channels table."""

from __future__ import annotations

from pathlib import Path

import yaml

from . import db

# worker/seeds/channels.yaml relative to this file (src/hearsay_worker/seeds.py).
DEFAULT_SEEDS_PATH = Path(__file__).resolve().parents[2] / "seeds" / "channels.yaml"

_VALID_LANGS = {"ja", "yue", "cmn"}
_PLACEHOLDER_MARKER = "PLACEHOLDER"


def load_seed_file(path: Path | str | None = None) -> list[dict]:
    path = Path(path) if path else DEFAULT_SEEDS_PATH
    data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    return data.get("channels", []) or []


def load_seeds(path: Path | str | None = None, *, allow_placeholders: bool = False) -> dict:
    """Upsert seed channels. Skips obvious placeholders unless allow_placeholders=True."""
    entries = load_seed_file(path)
    upserted = 0
    skipped_placeholder = 0
    for e in entries:
        yt_channel_id = e["yt_channel_id"]
        lang = e["language"]
        if lang not in _VALID_LANGS:
            raise ValueError(f"seed {yt_channel_id!r}: invalid language {lang!r}")
        if not allow_placeholders and _PLACEHOLDER_MARKER in yt_channel_id:
            skipped_placeholder += 1
            continue
        db.upsert_channel(
            yt_channel_id=yt_channel_id,
            title=e.get("title") or yt_channel_id,
            language=lang,
            trust_tier=int(e.get("trust_tier", 2)),
            active=bool(e.get("active", True)),
            notes=e.get("notes"),
        )
        upserted += 1
    return {"upserted": upserted, "skipped_placeholder": skipped_placeholder}
