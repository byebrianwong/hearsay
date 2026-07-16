"""Cantonese tokenization (pycantonese segmentation + jyutping)."""

from hearsay_worker.normalize import canon_reading, normalize_text
from hearsay_worker.tokenize import tokenize_yue, yue_reading


def test_mgoi_jyutping():
    # golden test (HANDOFF section 17): 唔該 -> m4goi1 (canonical, spaces stripped).
    assert yue_reading("唔該") == "m4goi1"


def test_mgoi_token_reading():
    toks = tokenize_yue("唔該")
    assert toks
    assert "".join(t["reading"] for t in toks if t["reading"]) == "m4goi1"
    assert "".join(t["surface"] for t in toks) == "唔該"


def test_jyutping_query_canonicalizes_to_a_match():
    # A user typing "m4 goi1" is canonicalized on the web exactly like the stored reading.
    query_canon = canon_reading("m4 goi1")
    assert query_canon == yue_reading("唔該") == "m4goi1"


def test_simplified_text_norm_still_yields_jyutping():
    # The pipeline tokenizes text_norm, which is t2s -> Simplified. pycantonese needs
    # Traditional (該, not 该), so the yue tokenizer must restore it. This protects the
    # Phase 1.5 golden test (m4 goi1 finds 唔該) end to end.
    simplified = normalize_text("唔該", "yue")
    assert simplified == "唔该"  # t2s converted 該 -> 该
    assert yue_reading(simplified) == "m4goi1"
    toks = tokenize_yue(simplified)
    assert "".join(t["reading"] for t in toks if t["reading"]) == "m4goi1"


def test_mgoi_distinct_from_doz6():
    # 唔該 (thanks-for-service) must be distinct from 多謝.
    assert yue_reading("多謝") != yue_reading("唔該")


def test_readings_canonical_and_lemma_is_surface():
    toks = tokenize_yue("我唔知你講咩")
    assert toks
    for t in toks:
        assert t["lemma"] == t["surface"]  # yue: lemma == surface
        if t["reading"]:
            assert t["reading"] == t["reading"].lower()
            assert " " not in t["reading"]
