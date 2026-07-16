"""Transcript acquisition (HANDOFF section 9.2), first success wins.

Order per video:
  1. Manual captions in the video's language (youtube-transcript-api).
  2. ja / cmn only: auto captions.
  3. ASR (Groq default; SenseVoice optional).

Cantonese (yue) skips captions entirely and always uses ASR (section 9a).

Politeness/resilience: sleep 2-5s between transcript fetches; exponential backoff on
RequestBlocked/IpBlocked via tenacity (3 attempts); after that, raise TranscriptBlocked so
the job fails with a clear error. Imports of youtube-transcript-api are lazy.
"""

from __future__ import annotations

import random
import time
from dataclasses import dataclass

from tenacity import (
    retry,
    retry_if_exception_type,
    stop_after_attempt,
    wait_exponential,
)

# Caption language codes to try per app language. Traditional Chinese is fine here — it is
# normalized to Simplified via t2s at store time.
CAPTION_CODES = {
    "ja": ["ja"],
    "cmn": ["zh-Hans", "zh-CN", "zh", "zh-Hant", "zh-TW"],
    "yue": ["zh-HK", "yue", "zh-Hant", "zh-TW", "zh"],
}

_POLITE_MIN_S = 2.0
_POLITE_MAX_S = 5.0


@dataclass
class TranscriptResult:
    cues: list[dict]  # [{start_ms, end_ms, text}]
    source: str  # transcript_source enum value


class TranscriptBlocked(RuntimeError):
    """YouTube blocked transcript fetching from this IP after retries."""


class TranscriptUnavailable(RuntimeError):
    """No transcript could be acquired and ASR was not permitted."""


def polite_sleep() -> None:
    time.sleep(random.uniform(_POLITE_MIN_S, _POLITE_MAX_S))


def _snippets_to_cues(fetched) -> list[dict]:
    cues: list[dict] = []
    for sn in fetched:
        text = (sn.text or "").strip()
        if not text:
            continue
        start = float(sn.start)
        dur = float(sn.duration or 0.0)
        cues.append(
            {
                "start_ms": int(round(start * 1000)),
                "end_ms": int(round((start + dur) * 1000)),
                "text": text,
            }
        )
    return cues


def _block_errors():
    from youtube_transcript_api import IpBlocked, RequestBlocked

    return (RequestBlocked, IpBlocked)


def _fetch_captions(video_id: str, langs: list[str], *, generated: bool) -> list[dict]:
    from youtube_transcript_api import IpBlocked, RequestBlocked, YouTubeTranscriptApi

    @retry(
        retry=retry_if_exception_type((RequestBlocked, IpBlocked)),
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=2, min=2, max=30),
        reraise=True,
    )
    def _do() -> list[dict]:
        api = YouTubeTranscriptApi()
        tl = api.list(video_id)
        transcript = (
            tl.find_generated_transcript(langs)
            if generated
            else tl.find_manually_created_transcript(langs)
        )
        return _snippets_to_cues(transcript.fetch())

    return _do()


def _asr(video_id: str, language: str) -> TranscriptResult:
    from . import asr

    cues, source = asr.transcribe_video(video_id, language)
    return TranscriptResult(cues=cues, source=source)


def acquire_transcript(
    video_id: str,
    language: str,
    *,
    allow_asr: bool = True,
) -> TranscriptResult:
    """Acquire the best available transcript for a video (first success wins)."""
    from youtube_transcript_api import (
        NoTranscriptFound,
        TranscriptsDisabled,
    )

    block_errors = _block_errors()
    langs = CAPTION_CODES.get(language, [])

    # yue: never trust captions (section 9a).
    if language == "yue":
        return _asr(video_id, language)

    # 1. manual captions
    try:
        polite_sleep()
        cues = _fetch_captions(video_id, langs, generated=False)
        if cues:
            return TranscriptResult(cues=cues, source="manual_captions")
    except block_errors as e:
        raise TranscriptBlocked(
            f"YouTube blocked transcript fetch for {video_id!r} after 3 attempts: {e}"
        ) from e
    except (NoTranscriptFound, TranscriptsDisabled):
        pass

    # 2. auto captions (ja / cmn only)
    if language in ("ja", "cmn"):
        try:
            polite_sleep()
            cues = _fetch_captions(video_id, langs, generated=True)
            if cues:
                return TranscriptResult(cues=cues, source="auto_captions")
        except block_errors as e:
            raise TranscriptBlocked(
                f"YouTube blocked transcript fetch for {video_id!r} after 3 attempts: {e}"
            ) from e
        except (NoTranscriptFound, TranscriptsDisabled):
            pass

    # 3. ASR fallback
    if allow_asr:
        return _asr(video_id, language)

    raise TranscriptUnavailable(
        f"No captions for {video_id!r} in {language!r} and ASR was disabled."
    )
