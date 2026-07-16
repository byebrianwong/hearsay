"""segment merging (HANDOFF section 9.3): 3-15s bounds, split on 。？！."""

from hearsay_worker.segmenter import merge_cues


def _idxs(segs):
    return [s["idx"] for s in segs]


def test_splits_on_sentence_final_punctuation():
    cues = [
        (0, 1000, "こんにちは"),
        (1000, 2000, "みなさん"),
        (2000, 3500, "元気ですか？"),  # sentence end, buffer >= 3s -> flush here
        (3500, 5000, "今日は"),
        (5000, 6500, "いい天気です。"),  # sentence end, buffer >= 3s -> flush here
        (6500, 8000, "散歩しましょう"),  # trailing remainder
    ]
    segs = merge_cues(cues)
    assert len(segs) == 3
    assert _idxs(segs) == [0, 1, 2]

    assert segs[0]["start_ms"] == 0
    assert segs[0]["end_ms"] == 3500
    assert segs[0]["text"] == "こんにちはみなさん元気ですか？"

    assert segs[1]["start_ms"] == 3500
    assert segs[1]["end_ms"] == 6500
    assert segs[1]["text"].endswith("。")

    # trailing remainder is kept even though it is < 3s
    assert segs[2]["start_ms"] == 6500
    assert segs[2]["end_ms"] == 8000


def test_no_sentence_ends_within_15s_ceiling():
    # No punctuation: merge until adding the next cue would exceed 15s.
    cues = [(i * 4000, (i + 1) * 4000, chr(ord("a") + i)) for i in range(5)]
    #   0-4000 a, 4000-8000 b, 8000-12000 c, 12000-16000 d, 16000-20000 e
    segs = merge_cues(cues)
    assert len(segs) == 2
    assert segs[0]["text"] == "abc"  # 0..12000 (adding d would hit 16000 > 15000)
    assert segs[0]["end_ms"] == 12000
    assert segs[1]["text"] == "de"
    for s in segs:
        assert (s["end_ms"] - s["start_ms"]) <= 15000


def test_short_buffer_keeps_merging_past_punctuation():
    # A sentence end before the 3s minimum does NOT split; merging continues.
    cues = [
        (0, 800, "はい。"),  # ends in 。 but only 0.8s -> keep going
        (800, 1600, "そうです。"),  # 1.6s -> keep going
        (1600, 4000, "わかりました。"),  # now 4s -> flush
    ]
    segs = merge_cues(cues)
    assert len(segs) == 1
    # Internal punctuation is preserved; cues are joined verbatim.
    assert segs[0]["text"] == "はい。そうです。わかりました。"
    assert segs[0]["start_ms"] == 0
    assert segs[0]["end_ms"] == 4000


def test_overlong_single_cue_becomes_its_own_segment():
    cues = [
        (0, 20000, "とても長い一つの発話"),  # 20s single cue, over the ceiling
        (20000, 23000, "次の文です。"),
    ]
    segs = merge_cues(cues)
    assert len(segs) == 2
    assert segs[0]["start_ms"] == 0
    assert segs[0]["end_ms"] == 20000
    assert segs[1]["end_ms"] == 23000


def test_malformed_cues_are_skipped():
    cues = [
        (0, 3500, "正しい文です。"),
        (5000, 4000, "壊れた"),  # end < start -> skipped
    ]
    segs = merge_cues(cues)
    assert len(segs) == 1
    assert segs[0]["text"] == "正しい文です。"


def test_idx_is_contiguous_from_zero():
    cues = [(i * 3000, (i + 1) * 3000, "文です。") for i in range(4)]
    segs = merge_cues(cues)
    assert _idxs(segs) == list(range(len(segs)))
