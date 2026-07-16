"""Japanese tokenization (fugashi + unidic-lite).

The dictionary ships bundled inside the unidic-lite wheel, so this runs offline once
`uv sync` has installed dependencies.
"""

from hearsay_worker.tokenize import tokenize_ja


def test_conjugation_shares_dictionary_form_lemma():
    # golden test (HANDOFF section 17): 食べる must match its conjugations via lemma.
    for sentence in ["昨日ケーキを食べた", "今食べています", "食べる", "食べない"]:
        toks = tokenize_ja(sentence)
        lemmas = [t["lemma"] for t in toks]
        assert "食べる" in lemmas, f"{sentence}: {lemmas}"


def test_taberu_lemma_reading_is_hiragana():
    toks = tokenize_ja("昨日ケーキを食べた")
    verb = next(t for t in toks if t["lemma"] == "食べる")
    # kana query たべる (canonicalized) matches every conjugation via lemma_reading.
    assert verb["lemma_reading"] == "たべる"
    assert verb["surface"].startswith("食べ")


def test_readings_are_canonical_hiragana():
    toks = tokenize_ja("コーヒーを飲む")
    for t in toks:
        for key in ("reading", "lemma_reading"):
            r = t[key]
            if r:
                assert r == r.lower()
                assert " " not in r
                # no katakana left in the shifted range
                assert all(not (0x30A1 <= ord(c) <= 0x30F6) for c in r), r


def test_obaachan_handled():
    # golden test: おばあちゃん tokenizes without error and round-trips its surface.
    toks = tokenize_ja("おばあちゃん")
    assert toks
    assert "".join(t["surface"] for t in toks) == "おばあちゃん"


def test_token_shape():
    toks = tokenize_ja("食べる")
    assert toks
    for t in toks:
        assert set(t) == {"token_idx", "surface", "lemma", "reading", "lemma_reading", "pos"}
    assert [t["token_idx"] for t in toks] == list(range(len(toks)))
