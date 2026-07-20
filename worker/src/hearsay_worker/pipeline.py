"""Per-video ingestion pipeline (HANDOFF section 9).

metadata -> transcript -> segment -> tokenize -> write (video + segments + tokens) ->
status='indexed'. Every failure writes ``error`` on the video row and re-raises, so nothing
fails silently.

Tokens are built from ``text_norm`` (NFKC everywhere; t2s for cmn/yue), NOT the display
text. Search compares a normalized query against ``segment_tokens.surface``/``lemma`` and
``reading``/``lemma_reading``; storing tokens of the un-normalized (e.g. Traditional) text
would never match a normalized (Simplified) query.
"""

from __future__ import annotations

from datetime import UTC, datetime

from . import db
from .cantonese import is_swc_or_garbage
from .normalize import normalize_text
from .segmenter import merge_cues
from .tokenize import tokenize
from .transcripts import acquire_transcript
from .youtube import MAX_VIDEO_SECONDS, fetch_video_metadata


class PipelineError(RuntimeError):
    pass


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _prepare_segments(cues: list[dict], language: str) -> tuple[list[dict], int]:
    """Segment + normalize + tokenize. Returns (segments, total_token_count)."""
    segments = merge_cues(cues)
    total_tokens = 0
    for seg in segments:
        text_norm = normalize_text(seg["text"], language)
        seg["text_norm"] = text_norm
        tokens = tokenize(text_norm, language)
        seg["tokens"] = tokens
        total_tokens += len(tokens)
    return segments, total_tokens


def _normalized_full_text(cues: list[dict], language: str) -> str:
    return normalize_text("".join(c.get("text", "") for c in cues), language)


def index_video(
    yt_video_id: str,
    *,
    language: str | None = None,
    channel_row: dict | None = None,
    allow_asr: bool = True,
    require_word: str | None = None,
    new_channel_trust_tier: int = 2,
    new_channel_active: bool = True,
) -> dict:
    """Index one video. Returns a summary dict.

    ``channel_row`` (curated) fixes the channel and language. Otherwise the channel is
    resolved/created from metadata and ``language`` must be supplied (e.g. a deepen job's
    language); a newly created channel uses ``new_channel_trust_tier`` /
    ``new_channel_active`` (deepening passes tier 3, inactive). ``require_word`` (deepening)
    drops the video unless the normalized word appears in the transcript.
    """
    meta = fetch_video_metadata(yt_video_id)

    # Resolve channel + language.
    if channel_row is not None:
        channel = channel_row
        lang = channel["language"]
    else:
        if language is None:
            # Fall back to an existing channel's language if we already know this channel.
            existing = db.get_channel(meta["yt_channel_id"]) if meta["yt_channel_id"] else None
            if existing is None:
                raise PipelineError(
                    f"language is required to index {yt_video_id!r} for a new channel"
                )
            language = existing["language"]
        lang = language
        channel = db.get_or_create_channel(
            yt_channel_id=meta["yt_channel_id"],
            title=meta.get("channel_title") or meta["yt_channel_id"],
            language=lang,
            trust_tier=new_channel_trust_tier,
            active=new_channel_active,
        )

    # Skip over-long videos (section 9.1).
    if meta["duration_s"] and meta["duration_s"] > MAX_VIDEO_SECONDS:
        video = db.upsert_video(
            yt_video_id=yt_video_id,
            channel_id=channel["id"],
            language=lang,
            title=meta.get("title"),
            duration_s=meta.get("duration_s"),
            status="skipped",
        )
        db.mark_video_skipped(video["id"], f"duration {meta['duration_s']}s exceeds 3h cap")
        return {"status": "skipped", "reason": "too_long", "yt_video_id": yt_video_id}

    video = db.upsert_video(
        yt_video_id=yt_video_id,
        channel_id=channel["id"],
        language=lang,
        title=meta.get("title"),
        duration_s=meta.get("duration_s"),
        status="pending",
    )
    video_id = video["id"]

    try:
        tr = acquire_transcript(yt_video_id, lang, allow_asr=allow_asr)

        # Deepening: keep only if the normalized word is actually spoken.
        if require_word is not None:
            haystack = _normalized_full_text(tr.cues, lang)
            needle = normalize_text(require_word, lang)
            if needle not in haystack:
                db.mark_video_skipped(video_id, f"word {require_word!r} not present")
                return {
                    "status": "skipped",
                    "reason": "word_absent",
                    "yt_video_id": yt_video_id,
                    "segments": 0,
                }

        segments, total_tokens = _prepare_segments(tr.cues, lang)
        if not segments:
            db.mark_video_skipped(video_id, "empty transcript after segmentation")
            return {"status": "skipped", "reason": "empty", "yt_video_id": yt_video_id}

        # Cantonese quality gate (section 9a): downgrade + log, never delete.
        trust_tier_override = None
        notes = None
        if lang == "yue":
            full_text = "".join(s["text"] for s in segments)
            if is_swc_or_garbage(full_text, total_tokens):
                trust_tier_override = 3
                notes = (
                    "yue quality gate: Cantonese-marker rate near zero — likely SWC or "
                    "garbage ASR. Downgraded to tier 3, flagged for review."
                )

        n_segments = db.replace_segments_and_tokens(
            video_id=video_id, language=lang, segments=segments
        )

        db.update_video(
            video_id,
            status="indexed",
            transcript_source=tr.source,
            trust_tier_override=trust_tier_override,
            notes=notes,
            error=None,
            indexed_at=_now_iso(),
        )
        return {
            "status": "indexed",
            "yt_video_id": yt_video_id,
            "transcript_source": tr.source,
            "segments": n_segments,
            "tokens": total_tokens,
            "trust_tier_override": trust_tier_override,
        }
    except Exception as e:
        db.mark_video_failed(video_id, f"{type(e).__name__}: {e}")
        raise PipelineError(f"failed to index {yt_video_id!r}: {e}") from e


def index_channel(
    channel_url_or_id: str, *, limit: int | None = None, reindex: bool = False
) -> dict:
    """Index a curated channel's videos. Per-video failures are recorded and skipped.

    Videos already stored with ``status='indexed'`` are skipped so a re-run (or a larger
    ``--limit``) picks up new/failed videos without re-fetching captions, re-running ASR, or
    re-hitting YouTube for finished work — the IP-block and cost risk of HANDOFF sections 9
    and 16. Pass ``reindex=True`` to force reprocessing of everything (e.g. after a tokenizer
    change; ``retokenize`` is usually the cheaper tool for that).
    """
    from .youtube import list_channel_videos

    listing = list_channel_videos(channel_url_or_id, limit=limit)
    channel = db.get_channel(listing["yt_channel_id"])
    if channel is None:
        raise PipelineError(
            f"channel {listing['yt_channel_id']!r} is not in the channels table. "
            f"Seed it first (worker/seeds/channels.yaml + `hearsay load-seeds`) so its "
            f"language and trust tier are known."
        )
    if not channel.get("active", True):
        raise PipelineError(f"channel {channel['yt_channel_id']!r} is inactive; not indexing")

    video_ids = listing["video_ids"]
    skipped_existing = 0
    if not reindex:
        done = db.indexed_video_ids(video_ids)
        if done:
            video_ids = [vid for vid in video_ids if vid not in done]
            skipped_existing = len(done)

    checked = indexed = failed = segments_added = 0
    for vid in video_ids:
        checked += 1
        try:
            summary = index_video(vid, channel_row=channel)
            if summary["status"] == "indexed":
                indexed += 1
                segments_added += summary.get("segments", 0)
        except PipelineError:
            failed += 1
    return {
        "channel": channel["yt_channel_id"],
        "videos_checked": checked,
        "videos_indexed": indexed,
        "videos_failed": failed,
        "videos_skipped_existing": skipped_existing,
        "segments_added": segments_added,
    }


def retokenize_all() -> dict:
    """Rebuild segment_tokens for every stored segment (HANDOFF section 9 retokenize).

    Re-derives text_norm from the display text and re-tokenizes, so a tokenizer or
    normalization change can be applied without re-fetching transcripts.
    """
    segments = 0
    for seg in db.iter_indexed_segments():
        lang = seg["language"]
        text_norm = normalize_text(seg["text"], lang)
        tokens = tokenize(text_norm, lang)
        db.replace_tokens_for_segment(seg["id"], lang, tokens)
        segments += 1
    return {"segments_retokenized": segments}
