"""Groq Whisper ASR backend (default).

whisper-large-v3-turbo via Groq's OpenAI-compatible audio endpoint. Implemented as a plain
HTTPS call (httpx) so no SDK is required and the key/import stay lazy — a missing GROQ_API_KEY
never breaks non-ASR code paths.
"""

from __future__ import annotations

import os

_ENDPOINT = "https://api.groq.com/openai/v1/audio/transcriptions"
_MODEL = "whisper-large-v3-turbo"

# Whisper language hints. Cantonese has no ISO-639-1 code and Whisper handles it weakly, so
# we hint 'zh'; SenseVoice (ASR_ENGINE=sensevoice) is the preferred engine for yue.
_WHISPER_LANG = {"ja": "ja", "cmn": "zh", "yue": "zh"}


def transcribe(audio_path: str, language: str) -> list[dict]:
    import httpx

    from ..config import require_groq_api_key

    key = require_groq_api_key()
    lang_hint = _WHISPER_LANG.get(language)

    with open(audio_path, "rb") as f:
        files = {"file": (os.path.basename(audio_path), f, "application/octet-stream")}
        data = {
            "model": _MODEL,
            "response_format": "verbose_json",
            "temperature": "0",
        }
        if lang_hint:
            data["language"] = lang_hint
        resp = httpx.post(
            _ENDPOINT,
            headers={"Authorization": f"Bearer {key}"},
            files=files,
            data=data,
            timeout=300.0,
        )
    resp.raise_for_status()
    payload = resp.json()

    cues: list[dict] = []
    for seg in payload.get("segments", []):
        text = (seg.get("text") or "").strip()
        if not text:
            continue
        cues.append(
            {
                "start_ms": int(round(float(seg.get("start", 0.0)) * 1000)),
                "end_ms": int(round(float(seg.get("end", 0.0)) * 1000)),
                "text": text,
            }
        )
    return cues
