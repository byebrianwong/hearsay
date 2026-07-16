"""Per-language tokenization.

Each ``tokenize_<lang>(text)`` returns a list of token dicts:

    {
      "token_idx":     int,        # position within the segment
      "surface":       str,        # as it appears
      "lemma":         str,        # dictionary form (see note for ja)
      "reading":       str | None, # canonical reading of the surface
      "lemma_reading": str | None, # canonical reading of the dictionary form
      "pos":           str | None, # coarse part of speech (ja only for now)
    }

The keys line up 1:1 with ``segment_tokens`` columns. Readings are stored in the
canonical form (lowercase, no spaces; ja = hiragana) so the web's reading search matches.

Japanese ``lemma`` note: we store the unidic *orthographic* dictionary form
(``orthBase`` / 書字形基本形), not the raw lexeme id (``lemma`` / 語彙素). The RPC in
``0003_search.sql`` compares the raw query text literally against ``segment_tokens.lemma``
(``st.lemma = p_query_norm``), and the 語彙素 field carries source-language suffixes and
kanji-izes kana words (コーヒー→"コーヒー-coffee", いる→"居る") that a user would never
type, which would break that lookup. ``orthBase`` is the clean dictionary form a learner
types (食べた→食べる, コーヒー→コーヒー, いる→いる) and equals 語彙素 for the golden case.
"""

from __future__ import annotations

from functools import lru_cache

from .normalize import canon_reading, to_hiragana, to_traditional

# unidic uses "*" for an absent feature value.
_MISSING = {None, "", "*"}


def _feat(value):
    return None if value in _MISSING else value


# --------------------------------------------------------------------------- ja


@lru_cache(maxsize=1)
def _ja_tagger():
    # Imported and constructed lazily: fugashi + unidic-lite load a dictionary, which we
    # don't want to pay for at import time (keeps `import hearsay_worker` cheap for tests).
    import fugashi

    return fugashi.Tagger()


def tokenize_ja(text: str) -> list[dict]:
    tagger = _ja_tagger()
    tokens: list[dict] = []
    idx = 0
    for word in tagger(text):
        surface = word.surface
        if not surface or not surface.strip():
            continue
        f = word.feature
        orth_base = _feat(getattr(f, "orthBase", None)) or surface
        surf_kana = _feat(getattr(f, "kana", None))
        base_kana = _feat(getattr(f, "kanaBase", None))

        reading = canon_reading(to_hiragana(surf_kana)) if surf_kana else None
        lemma_reading = (
            canon_reading(to_hiragana(base_kana)) if base_kana else reading
        )
        tokens.append(
            {
                "token_idx": idx,
                "surface": surface,
                "lemma": orth_base,
                "reading": reading,
                "lemma_reading": lemma_reading,
                "pos": _feat(getattr(f, "pos1", None)),
            }
        )
        idx += 1
    return tokens


# -------------------------------------------------------------------------- cmn


def cmn_reading(text: str) -> str:
    """Canonical toned-pinyin reading for a whole string (helper; also used in tests)."""
    from pypinyin import Style, lazy_pinyin

    syllables = lazy_pinyin(
        text, style=Style.TONE3, neutral_tone_with_five=True, v_to_u=True
    )
    return canon_reading("".join(syllables))


def tokenize_cmn(text: str) -> list[dict]:
    import jieba

    tokens: list[dict] = []
    idx = 0
    for word in jieba.cut(text):
        if not word or not word.strip():
            continue
        reading = cmn_reading(word)
        tokens.append(
            {
                "token_idx": idx,
                "surface": word,
                "lemma": word,  # cmn: lemma == surface (HANDOFF section 6)
                "reading": reading,
                "lemma_reading": reading,
                "pos": None,
            }
        )
        idx += 1
    return tokens


# -------------------------------------------------------------------------- yue


def yue_reading(text: str) -> str:
    """Canonical jyutping reading for a whole string (helper; also used in tests)."""
    import pycantonese

    parts = []
    for _, jp in pycantonese.characters_to_jyutping(to_traditional(text)):
        if jp:
            parts.append(jp)
    return canon_reading("".join(parts))


def tokenize_yue(text: str) -> list[dict]:
    import pycantonese

    # pycantonese's jyutping dictionary is Traditional-based and returns None for Simplified
    # characters, so convert first. text_norm arrives here Simplified (t2s), so this restores
    # readings; on already-Traditional input it is a no-op.
    tokens: list[dict] = []
    idx = 0
    for word, jp in pycantonese.characters_to_jyutping(to_traditional(text)):
        if not word or not word.strip():
            continue
        reading = canon_reading(jp) if jp else None
        tokens.append(
            {
                "token_idx": idx,
                "surface": word,
                "lemma": word,  # yue: lemma == surface (HANDOFF section 6)
                "reading": reading,
                "lemma_reading": reading,
                "pos": None,
            }
        )
        idx += 1
    return tokens


# ----------------------------------------------------------------------- dispatch

_TOKENIZERS = {
    "ja": tokenize_ja,
    "cmn": tokenize_cmn,
    "yue": tokenize_yue,
}


def tokenize(text: str, lang: str) -> list[dict]:
    try:
        fn = _TOKENIZERS[lang]
    except KeyError as e:
        raise ValueError(f"unsupported language: {lang!r}") from e
    return fn(text)
