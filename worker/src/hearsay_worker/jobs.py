"""Job queue worker loop (HANDOFF section 9 jobs table).

Polls the ``jobs`` table every 30s, runs **one job at a time**, transitions
queued -> running -> done/failed, increments ``attempts``, stamps ``started_at`` /
``finished_at`` and writes a ``result`` jsonb summary. Job types:
``index_channel {yt_channel_id, limit?, reindex?}``, ``index_video {yt_video_id}``,
``deepen_word {word, language}``.
"""

from __future__ import annotations

import logging
import threading
import time

from . import db, deepen, pipeline

log = logging.getLogger("hearsay.jobs")

POLL_INTERVAL_S = 30


def run_job(job: dict) -> dict:
    """Execute a claimed job and return its result summary."""
    job_type = job["type"]
    payload = job.get("payload") or {}

    if job_type == "index_channel":
        return pipeline.index_channel(
            payload["yt_channel_id"],
            limit=payload.get("limit"),
            reindex=bool(payload.get("reindex", False)),
        )
    if job_type == "index_video":
        return pipeline.index_video(payload["yt_video_id"])
    if job_type == "deepen_word":
        return deepen.deepen_word(payload["word"], payload["language"])

    raise ValueError(f"unknown job type: {job_type!r}")


def process_one() -> bool:
    """Claim and run a single queued job. Returns True if one was processed."""
    for job in db.get_queued_jobs():
        claimed = db.claim_job(job)
        if claimed is None:
            continue  # another worker took it
        job_id = claimed["id"]
        log.info("running job %s (%s)", job_id, claimed["type"])
        try:
            result = run_job(claimed)
            db.finish_job(job_id, status="done", result=result)
            log.info("job %s done: %s", job_id, result)
        except Exception as e:  # noqa: BLE001 - jobs must never crash the loop silently
            log.exception("job %s failed", job_id)
            db.finish_job(job_id, status="failed", error=f"{type(e).__name__}: {e}")
        return True
    return False


def worker_loop(
    poll_interval: int = POLL_INTERVAL_S,
    stop_event: threading.Event | None = None,
) -> None:
    """Drain the queue forever, sleeping ``poll_interval`` seconds when idle."""
    log.info("worker started; polling every %ss", poll_interval)
    while stop_event is None or not stop_event.is_set():
        try:
            ran = process_one()
        except Exception:  # noqa: BLE001 - a transient DB error should not kill the worker
            log.exception("worker poll error")
            ran = False
        if not ran:
            if stop_event is not None:
                stop_event.wait(poll_interval)
            else:
                time.sleep(poll_interval)
