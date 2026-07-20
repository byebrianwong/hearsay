"""Supabase data-access layer (service-role key; bypasses RLS).

The client is created lazily on first use so importing this module never needs env vars
or a network connection. PostgREST has no cross-table transaction, so a video is indexed
by: upsert the video row, replace its segments (delete + insert), insert tokens, then flip
the status to ``indexed``. Any failure marks the video ``failed`` with an ``error`` and
removes partial segments, so nothing is left half-indexed and nothing fails silently.
"""

from __future__ import annotations

from collections.abc import Iterable
from datetime import UTC, datetime
from functools import lru_cache
from typing import Any

from .config import get_settings

_SEGMENT_CHUNK = 500
_TOKEN_CHUNK = 500

# hearsay lives in its own Postgres schema so it can share a Supabase project with other
# apps (see supabase/migrations/0001_init.sql). All table/RPC calls target this schema.
DB_SCHEMA = "hearsay"


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


@lru_cache(maxsize=1)
def get_client():
    from supabase import ClientOptions, create_client

    s = get_settings()
    return create_client(
        s.supabase_url,
        s.supabase_secret_key,
        options=ClientOptions(schema=DB_SCHEMA),
    )


def _chunked(rows: list, size: int) -> Iterable[list]:
    for i in range(0, len(rows), size):
        yield rows[i : i + size]


# --------------------------------------------------------------------------- channels


def get_channel(yt_channel_id: str) -> dict | None:
    res = (
        get_client()
        .table("channels")
        .select("*")
        .eq("yt_channel_id", yt_channel_id)
        .limit(1)
        .execute()
    )
    return res.data[0] if res.data else None


def upsert_channel(
    *,
    yt_channel_id: str,
    title: str,
    language: str,
    trust_tier: int = 2,
    active: bool = True,
    notes: str | None = None,
) -> dict:
    row = {
        "yt_channel_id": yt_channel_id,
        "title": title,
        "language": language,
        "trust_tier": trust_tier,
        "active": active,
        "notes": notes,
    }
    res = (
        get_client()
        .table("channels")
        .upsert(row, on_conflict="yt_channel_id")
        .execute()
    )
    return res.data[0]


def get_or_create_channel(
    *,
    yt_channel_id: str,
    title: str,
    language: str,
    trust_tier: int = 2,
    active: bool = True,
    notes: str | None = None,
) -> dict:
    existing = get_channel(yt_channel_id)
    if existing:
        return existing
    return upsert_channel(
        yt_channel_id=yt_channel_id,
        title=title,
        language=language,
        trust_tier=trust_tier,
        active=active,
        notes=notes,
    )


# ----------------------------------------------------------------------------- videos


def get_video(yt_video_id: str) -> dict | None:
    res = (
        get_client()
        .table("videos")
        .select("*")
        .eq("yt_video_id", yt_video_id)
        .limit(1)
        .execute()
    )
    return res.data[0] if res.data else None


def existing_video_ids(yt_video_ids: list[str]) -> set[str]:
    if not yt_video_ids:
        return set()
    res = (
        get_client()
        .table("videos")
        .select("yt_video_id")
        .in_("yt_video_id", yt_video_ids)
        .execute()
    )
    return {r["yt_video_id"] for r in res.data}


def indexed_video_ids(yt_video_ids: list[str]) -> set[str]:
    """Subset of ``yt_video_ids`` already present with ``status='indexed'``.

    Used to skip finished videos on a channel re-run so we don't re-download audio, re-run
    ASR, or re-hit YouTube for work already done (HANDOFF sections 9, 16). Non-indexed rows
    (pending / failed / skipped) are intentionally excluded so a re-run can retry them.
    """
    if not yt_video_ids:
        return set()
    res = (
        get_client()
        .table("videos")
        .select("yt_video_id")
        .in_("yt_video_id", yt_video_ids)
        .eq("status", "indexed")
        .execute()
    )
    return {r["yt_video_id"] for r in res.data}


def upsert_video(
    *,
    yt_video_id: str,
    channel_id: str,
    language: str,
    title: str | None = None,
    duration_s: int | None = None,
    status: str = "pending",
) -> dict:
    row = {
        "yt_video_id": yt_video_id,
        "channel_id": channel_id,
        "language": language,
        "title": title,
        "duration_s": duration_s,
        "status": status,
    }
    res = get_client().table("videos").upsert(row, on_conflict="yt_video_id").execute()
    return res.data[0]


def update_video(video_id: str, **fields: Any) -> None:
    if not fields:
        return
    get_client().table("videos").update(fields).eq("id", video_id).execute()


def mark_video_failed(video_id: str, error: str) -> None:
    update_video(video_id, status="failed", error=error[:8000])


def mark_video_skipped(video_id: str, reason: str) -> None:
    update_video(video_id, status="skipped", notes=reason[:8000])


# --------------------------------------------------------------------- segments+tokens


def delete_video_segments(video_id: str) -> None:
    # segment_tokens cascade on segment delete (see 0001_init.sql).
    get_client().table("segments").delete().eq("video_id", video_id).execute()


def _insert_segments(video_id: str, language: str, segments: list[dict]) -> dict[int, int]:
    """Insert segment rows and return {idx: segment_id}."""
    idx_to_id: dict[int, int] = {}
    rows = [
        {
            "video_id": video_id,
            "idx": seg["idx"],
            "start_ms": seg["start_ms"],
            "end_ms": seg["end_ms"],
            "language": language,
            "text": seg["text"],
            "text_norm": seg["text_norm"],
        }
        for seg in segments
    ]
    for chunk in _chunked(rows, _SEGMENT_CHUNK):
        res = get_client().table("segments").insert(chunk).execute()
        for r in res.data:
            idx_to_id[r["idx"]] = r["id"]
    return idx_to_id


def _insert_tokens(rows: list[dict]) -> None:
    for chunk in _chunked(rows, _TOKEN_CHUNK):
        if chunk:
            get_client().table("segment_tokens").insert(chunk).execute()


def replace_segments_and_tokens(
    *,
    video_id: str,
    language: str,
    segments: list[dict],
) -> int:
    """Replace all segments+tokens for a video.

    ``segments`` is a list of dicts, each with ``idx/start_ms/end_ms/text/text_norm`` and a
    ``tokens`` list (dicts with ``token_idx/surface/lemma/reading/lemma_reading/pos``).
    Returns the number of segments written.

    PostgREST has no cross-table transaction, so this is a delete-then-insert. To honor the
    module contract ("nothing is left half-indexed"), a failure anywhere in the insert phase
    deletes whatever partial segments were written (tokens cascade) before re-raising, so the
    video is left with zero segments rather than a segments-without-tokens mix.
    """
    delete_video_segments(video_id)
    try:
        idx_to_id = _insert_segments(video_id, language, segments)

        token_rows: list[dict] = []
        for seg in segments:
            seg_id = idx_to_id[seg["idx"]]
            for tok in seg.get("tokens", []):
                token_rows.append(
                    {
                        "segment_id": seg_id,
                        "token_idx": tok["token_idx"],
                        "language": language,
                        "surface": tok["surface"],
                        "lemma": tok["lemma"],
                        "reading": tok["reading"],
                        "lemma_reading": tok["lemma_reading"],
                        "pos": tok.get("pos"),
                    }
                )
        _insert_tokens(token_rows)
    except Exception:
        # Leave no half-indexed state behind (see docstring). Best-effort cleanup; the
        # original error is what matters, so a failed cleanup must not mask it.
        try:
            delete_video_segments(video_id)
        except Exception:
            pass
        raise
    return len(segments)


# ------------------------------------------------------------------------------- jobs


def get_queued_jobs(limit: int = 10) -> list[dict]:
    res = (
        get_client()
        .table("jobs")
        .select("*")
        .eq("status", "queued")
        .order("created_at")
        .limit(limit)
        .execute()
    )
    return res.data


def claim_job(job: dict) -> dict | None:
    """Atomically claim a queued job. Returns the updated row, or None if lost the race."""
    res = (
        get_client()
        .table("jobs")
        .update(
            {
                "status": "running",
                "started_at": _now_iso(),
                "attempts": job.get("attempts", 0) + 1,
            }
        )
        .eq("id", job["id"])
        .eq("status", "queued")
        .execute()
    )
    return res.data[0] if res.data else None


def finish_job(
    job_id: str,
    *,
    status: str,
    error: str | None = None,
    result: dict | None = None,
) -> None:
    get_client().table("jobs").update(
        {
            "status": status,
            "finished_at": _now_iso(),
            "error": (error[:8000] if error else None),
            "result": result,
        }
    ).eq("id", job_id).execute()


def enqueue_job(job_type: str, payload: dict) -> dict:
    res = (
        get_client()
        .table("jobs")
        .insert({"type": job_type, "payload": payload})
        .execute()
    )
    return res.data[0]


# ------------------------------------------------------------------------- retokenize


def iter_indexed_segments(page_size: int = 1000):
    """Yield {id, language, text} for every segment, paged, for retokenization."""
    client = get_client()
    offset = 0
    while True:
        res = (
            client.table("segments")
            .select("id, language, text")
            .order("id")
            .range(offset, offset + page_size - 1)
            .execute()
        )
        if not res.data:
            break
        yield from res.data
        if len(res.data) < page_size:
            break
        offset += page_size


def replace_tokens_for_segment(segment_id: int, language: str, tokens: list[dict]) -> None:
    client = get_client()
    client.table("segment_tokens").delete().eq("segment_id", segment_id).execute()
    rows = [
        {
            "segment_id": segment_id,
            "token_idx": t["token_idx"],
            "language": language,
            "surface": t["surface"],
            "lemma": t["lemma"],
            "reading": t["reading"],
            "lemma_reading": t["lemma_reading"],
            "pos": t.get("pos"),
        }
        for t in tokens
    ]
    for chunk in _chunked(rows, _TOKEN_CHUNK):
        if chunk:
            client.table("segment_tokens").insert(chunk).execute()
