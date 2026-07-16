"""normalize.py must match web/src/lib/normalize.ts exactly (HANDOFF section 6)."""

from hearsay_worker.normalize import (
    canon_reading,
    collapse_whitespace,
    nfkc,
    normalize_text,
    to_hiragana,
)


def test_nfkc_folds_fullwidth():
    # Full-width latin/digits fold to ASCII under NFKC.
    assert nfkc("Ａ１２") == "A12"
    assert nfkc("ｶ") == "カ"  # half-width katakana -> full-width katakana


def test_collapse_whitespace_runs_to_single_space():
    assert collapse_whitespace("  a\t\n  b  ") == "a b"
    # NFKC turns the ideographic space into a normal space, which then collapses.
    assert collapse_whitespace(nfkc("こんにちは　　世界")) == "こんにちは 世界"


def test_cmn_and_yue_are_t2s():
    # 沒關係 (Traditional) -> 没关系 (Simplified) for matching.
    assert normalize_text("沒關係", "cmn") == "没关系"
    assert normalize_text("沒關係", "yue") == "没关系"
    assert normalize_text("聽日見", "yue") == "听日见"


def test_ja_is_never_t2s():
    # Japanese keeps its script; OpenCC must not run.
    assert normalize_text("沒關係", "ja") == "沒關係"
    assert normalize_text("食べる", "ja") == "食べる"


def test_normalize_text_applies_nfkc_and_collapse():
    assert normalize_text("Ａ　Ｂ", "ja") == "A B"


def test_to_hiragana_converts_katakana_only():
    assert to_hiragana("タベル") == "たべる"
    # The long-vowel mark ー (U+30FC) is outside the shifted range and passes through.
    assert to_hiragana("コーヒー") == "こーひー"
    # Non-katakana untouched.
    assert to_hiragana("食べるABC") == "食べるABC"


def test_canon_reading_lowercases_and_strips_all_whitespace():
    assert canon_reading("M4 Goi1") == "m4goi1"
    assert canon_reading("mei2 guan1 xi5") == "mei2guan1xi5"
    assert canon_reading("  タベル  ") == "タベル"  # lowercase is a no-op for kana
