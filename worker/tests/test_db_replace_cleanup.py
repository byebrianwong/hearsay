"""replace_segments_and_tokens must leave nothing half-indexed on failure (db.py contract).

PostgREST has no cross-table transaction, so segments are written by delete-then-insert.
If the insert phase fails (e.g. a transient network error mid-write), the function must
remove the partial rows it wrote so a video is never left with segments-but-no-tokens.
"""

from __future__ import annotations

import pytest

from hearsay_worker import db

SEGMENTS = [
    {
        "idx": 0,
        "start_ms": 0,
        "end_ms": 3000,
        "text": "食べる",
        "text_norm": "食べる",
        "tokens": [
            {
                "token_idx": 0,
                "surface": "食べる",
                "lemma": "食べる",
                "reading": "たべる",
                "lemma_reading": "たべる",
                "pos": "動詞",
            }
        ],
    }
]


def test_token_insert_failure_cleans_up_partial_segments(monkeypatch):
    deletes: list[str] = []

    monkeypatch.setattr(db, "delete_video_segments", lambda vid: deletes.append(vid))
    monkeypatch.setattr(db, "_insert_segments", lambda vid, lang, segs: {0: 111})

    def _boom(_rows):
        raise RuntimeError("network blip during token insert")

    monkeypatch.setattr(db, "_insert_tokens", _boom)

    with pytest.raises(RuntimeError, match="network blip"):
        db.replace_segments_and_tokens(video_id="v1", language="ja", segments=SEGMENTS)

    # Deleted once up front, once as cleanup — no half-indexed rows survive.
    assert deletes == ["v1", "v1"]


def test_success_path_deletes_only_once(monkeypatch):
    deletes: list[str] = []

    monkeypatch.setattr(db, "delete_video_segments", lambda vid: deletes.append(vid))
    monkeypatch.setattr(db, "_insert_segments", lambda vid, lang, segs: {0: 111})
    monkeypatch.setattr(db, "_insert_tokens", lambda rows: None)

    n = db.replace_segments_and_tokens(video_id="v1", language="ja", segments=SEGMENTS)

    assert n == 1
    assert deletes == ["v1"]  # no cleanup delete on the happy path


def test_cleanup_failure_does_not_mask_original_error(monkeypatch):
    calls = {"n": 0}

    def _delete(_vid):
        calls["n"] += 1
        if calls["n"] == 2:  # the cleanup delete also fails
            raise RuntimeError("cleanup delete failed")

    monkeypatch.setattr(db, "delete_video_segments", _delete)
    monkeypatch.setattr(db, "_insert_segments", lambda vid, lang, segs: {0: 111})

    def _boom(_rows):
        raise ValueError("original insert error")

    monkeypatch.setattr(db, "_insert_tokens", _boom)

    # The caller sees the ORIGINAL error, not the cleanup error.
    with pytest.raises(ValueError, match="original insert error"):
        db.replace_segments_and_tokens(video_id="v1", language="ja", segments=SEGMENTS)
    assert calls["n"] == 2
