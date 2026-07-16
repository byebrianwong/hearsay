"""Cantonese SWC/garbage quality gate (HANDOFF section 9a)."""

from hearsay_worker.cantonese import (
    count_marker_chars,
    is_swc_or_garbage,
    marker_rate,
)
from hearsay_worker.tokenize import tokenize_yue

# Conversational Cantonese: 唔 / 喺 / 冇 / 咗 / 嘅 markers present.
REAL_YUE = "我唔知你講咩，唔該晒你喺度等我，我哋嘅嘢冇咗啦。"
# Same meaning written as Standard Written Chinese: no Cantonese-specific chars.
SWC = "我不知道你在说什么，谢谢你在这里等我，我们的东西不见了。"
GARBAGE = "the quick brown fox jumps over the lazy dog again and again"


def test_markers_counted():
    assert count_marker_chars(REAL_YUE) >= 5
    assert count_marker_chars(SWC) == 0
    assert count_marker_chars(GARBAGE) == 0


def test_real_cantonese_rate_is_high():
    assert marker_rate(REAL_YUE, 20) > 1.0


def test_real_cantonese_passes_gate():
    assert not is_swc_or_garbage(REAL_YUE, 20)


def test_swc_is_flagged():
    assert is_swc_or_garbage(SWC, 20)


def test_garbage_is_flagged():
    assert is_swc_or_garbage(GARBAGE, 30)


def test_short_clip_is_not_judged():
    # Too little signal: a 3-token clip is never flagged even with zero markers.
    assert not is_swc_or_garbage(SWC, 3)


def test_real_cantonese_token_count_passes():
    # Integration with the actual tokenizer: real Cantonese should never be flagged.
    n_tokens = len(tokenize_yue(REAL_YUE))
    assert n_tokens > 0
    assert not is_swc_or_garbage(REAL_YUE, n_tokens)
