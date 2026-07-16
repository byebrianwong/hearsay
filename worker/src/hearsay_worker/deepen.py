"""Deepening jobs (HANDOFF section 10).

Discover candidate videos with ``yt-dlp ytsearch20:<word>`` (no Data API quota), filter by
duration and novelty, then index up to a few of them in the job's language — keeping a video
only if the normalized word is actually spoken. New channels are auto-created as tier 3 /
inactive so deepening never quietly enrolls a channel into bulk indexing.
"""

from __future__ import annotations

from . import db
from .pipeline import PipelineError, index_video
from .youtube import search_video_ids

_MIN_DURATION_S = 2 * 60
_MAX_DURATION_S = 30 * 60


def _duration_ok(duration) -> bool:
    # Unknown duration (None) is allowed through; metadata/segmentation still gate it.
    if duration is None:
        return True
    return _MIN_DURATION_S <= float(duration) <= _MAX_DURATION_S


def deepen_word(
    word: str,
    language: str,
    *,
    max_attempts: int = 10,
    max_indexed: int = 5,
) -> dict:
    candidates = search_video_ids(word, n=20)
    candidate_ids = [c["id"] for c in candidates if _duration_ok(c.get("duration"))]

    # Skip videos we already have.
    known = db.existing_video_ids(candidate_ids)
    candidate_ids = [vid for vid in candidate_ids if vid not in known]

    checked = indexed = segments_added = 0
    for vid in candidate_ids:
        if checked >= max_attempts or indexed >= max_indexed:
            break
        checked += 1
        try:
            summary = index_video(
                vid,
                language=language,
                require_word=word,
                new_channel_trust_tier=3,
                new_channel_active=False,
            )
        except PipelineError:
            continue
        if summary.get("status") == "indexed":
            indexed += 1
            segments_added += summary.get("segments", 0)

    return {
        "word": word,
        "language": language,
        "videos_checked": checked,
        "videos_indexed": indexed,
        "segments_added": segments_added,
    }
