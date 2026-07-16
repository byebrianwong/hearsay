"""ASR: one interface, two backends.

``transcribe(audio_path, language) -> list[cue]`` where a cue is
``{"start_ms": int, "end_ms": int, "text": str}``. Backend is chosen by ``ASR_ENGINE``
(``groq`` default, ``sensevoice`` local/optional). ``transcribe_video`` downloads bestaudio
to a temp file and **always deletes it in a finally block** (HANDOFF media policy — audio is
never kept). All heavy imports are lazy so importing this package is free.
"""

from __future__ import annotations

import os
import shutil
import tempfile
from contextlib import contextmanager

from ..config import get_settings

# ASR_ENGINE value -> transcript_source enum value
ENGINE_SOURCE = {
    "groq": "asr_groq_whisper",
    "sensevoice": "asr_sensevoice",
}


def _select_engine() -> str:
    return get_settings().asr_engine


@contextmanager
def downloaded_audio(video_id: str):
    """Download bestaudio for a video to a temp file; delete it (and its dir) on exit."""
    from yt_dlp import YoutubeDL

    tmpdir = tempfile.mkdtemp(prefix="hearsay_asr_")
    outtmpl = os.path.join(tmpdir, "%(id)s.%(ext)s")
    opts = {
        "quiet": True,
        "no_warnings": True,
        "format": "bestaudio/best",
        "outtmpl": outtmpl,
        # Keep it as a single audio file; no re-encoding needed for ASR APIs.
        "postprocessors": [],
    }
    try:
        with YoutubeDL(opts) as ydl:
            info = ydl.extract_info(
                f"https://www.youtube.com/watch?v={video_id}", download=True
            )
        path = None
        # Find the downloaded file for this id.
        for name in os.listdir(tmpdir):
            if name.startswith(info["id"]):
                path = os.path.join(tmpdir, name)
                break
        if not path:
            raise RuntimeError(f"audio download produced no file for {video_id!r}")
        yield path
    finally:
        # HARD REQUIREMENT: never keep downloaded audio.
        shutil.rmtree(tmpdir, ignore_errors=True)


def transcribe(audio_path: str, language: str) -> list[dict]:
    """Dispatch to the configured ASR backend."""
    engine = _select_engine()
    if engine == "sensevoice":
        from . import sensevoice

        return sensevoice.transcribe(audio_path, language)
    from . import groq

    return groq.transcribe(audio_path, language)


def transcribe_video(video_id: str, language: str) -> tuple[list[dict], str]:
    """Download audio, transcribe, delete audio. Returns (cues, transcript_source)."""
    engine = _select_engine()
    source = ENGINE_SOURCE[engine]
    with downloaded_audio(video_id) as audio_path:
        cues = transcribe(audio_path, language)
    return cues, source
