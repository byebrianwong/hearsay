"""SenseVoice timestamp parsing (_span_ms) tolerates FunASR's two return shapes.

FunASR may return 'timestamp' as a flat [start_ms, end_ms] pair or as a list of per-token
[start, end] pairs. The parser must yield the overall span for both and never raise on an
odd/missing value (the SenseVoice backend is the preferred engine for Cantonese).
"""

from __future__ import annotations

from hearsay_worker.asr.sensevoice import _span_ms


def test_flat_pair():
    assert _span_ms([120, 3400]) == (120, 3400)


def test_nested_per_token_pairs():
    # span = first pair's start .. last pair's end
    assert _span_ms([[0, 500], [500, 900], [900, 1500]]) == (0, 1500)


def test_nested_single_pair():
    assert _span_ms([[250, 780]]) == (250, 780)


def test_none_and_empty_yield_zero_span():
    assert _span_ms(None) == (0, 0)
    assert _span_ms([]) == (0, 0)


def test_malformed_values_do_not_raise():
    assert _span_ms(["a", "b"]) == (0, 0)  # non-numeric -> ValueError -> (0, 0)
    assert _span_ms("not-a-list") == (0, 0)
    # A degenerate single-element inner pair is harmless (start == end), never a crash.
    assert _span_ms([[1]]) == (1, 1)


def test_floats_are_coerced_to_int():
    assert _span_ms([12.9, 34.2]) == (12, 34)
