"""index_channel skips already-indexed videos on a re-run (HANDOFF sections 9, 16).

Re-running a channel must not re-download audio, re-run ASR, or re-hit YouTube for videos
already finished — that is the IP-block and cost risk the two-environment split guards
against. Non-indexed rows (failed/pending) stay eligible so a re-run can retry them, and
``reindex=True`` forces everything.
"""

from __future__ import annotations

import hearsay_worker.youtube as youtube
from hearsay_worker import db, pipeline

CHANNEL = {"id": "chan-uuid", "yt_channel_id": "UC123", "language": "ja", "active": True}


def _wire(monkeypatch, *, video_ids, indexed):
    """Stub the channel listing + DB lookups; record which videos get indexed."""
    monkeypatch.setattr(
        youtube,
        "list_channel_videos",
        lambda _c, limit=None: {"yt_channel_id": "UC123", "video_ids": list(video_ids)},
    )
    monkeypatch.setattr(pipeline.db, "get_channel", lambda _cid: CHANNEL)
    monkeypatch.setattr(pipeline.db, "indexed_video_ids", lambda ids: set(indexed))

    processed: list[str] = []

    def fake_index_video(vid, *, channel_row=None, **_kw):
        processed.append(vid)
        return {"status": "indexed", "segments": 2}

    monkeypatch.setattr(pipeline, "index_video", fake_index_video)
    return processed


def test_skips_already_indexed_videos(monkeypatch):
    processed = _wire(
        monkeypatch, video_ids=["a", "b", "c"], indexed=["a", "c"]
    )
    summary = pipeline.index_channel("UC123")

    assert processed == ["b"]  # only the not-yet-indexed video runs
    assert summary["videos_skipped_existing"] == 2
    assert summary["videos_checked"] == 1
    assert summary["videos_indexed"] == 1
    assert summary["segments_added"] == 2


def test_reindex_forces_all_videos(monkeypatch):
    # With reindex=True the indexed set must not even be consulted.
    def _boom(_ids):
        raise AssertionError("indexed_video_ids must not be queried when reindex=True")

    processed = _wire(monkeypatch, video_ids=["a", "b", "c"], indexed=["a", "c"])
    monkeypatch.setattr(pipeline.db, "indexed_video_ids", _boom)

    summary = pipeline.index_channel("UC123", reindex=True)

    assert processed == ["a", "b", "c"]
    assert summary["videos_skipped_existing"] == 0
    assert summary["videos_checked"] == 3


def test_all_indexed_processes_nothing(monkeypatch):
    processed = _wire(monkeypatch, video_ids=["a", "b"], indexed=["a", "b"])
    summary = pipeline.index_channel("UC123")

    assert processed == []
    assert summary["videos_skipped_existing"] == 2
    assert summary["videos_checked"] == 0
    assert summary["videos_indexed"] == 0


def test_indexed_video_ids_filters_by_status(monkeypatch):
    # The DB helper must scope to status='indexed' and only return candidates in the input.
    captured: dict = {}

    class _Q:
        def select(self, *_a):
            return self

        def in_(self, col, ids):
            captured["in_col"], captured["in_ids"] = col, ids
            return self

        def eq(self, col, val):
            captured[f"eq_{col}"] = val
            return self

        def execute(self):
            return type("R", (), {"data": [{"yt_video_id": "a"}]})()

    class _Client:
        def table(self, name):
            captured["table"] = name
            return _Q()

    monkeypatch.setattr(db, "get_client", lambda: _Client())

    out = db.indexed_video_ids(["a", "b"])
    assert out == {"a"}
    assert captured["table"] == "videos"
    assert captured["in_col"] == "yt_video_id"
    assert captured["in_ids"] == ["a", "b"]
    assert captured["eq_status"] == "indexed"


def test_indexed_video_ids_empty_input_makes_no_query(monkeypatch):
    monkeypatch.setattr(
        db, "get_client", lambda: (_ for _ in ()).throw(AssertionError("queried"))
    )
    assert db.indexed_video_ids([]) == set()
