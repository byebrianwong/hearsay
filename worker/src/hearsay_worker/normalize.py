"""Text + reading normalization.

MUST stay byte-for-byte compatible with ``web/src/lib/normalize.ts`` — search on the
web side normalizes a query with those rules and compares it against what this worker
stores in ``segments.text_norm`` and ``segment_tokens.reading`` / ``lemma_reading``.

Rules (HANDOFF section 6):
  * all languages: Unicode NFKC, collapse whitespace runs to a single space, trim.
  * cmn / yue: additionally OpenCC ``t2s`` (Traditional -> Simplified) for matching only.
  * ja: NFKC only (never t2s).

Reading canonical form (what the web's ``canonReading`` produces and what search looks
up): lowercase, tone numbers kept, all whitespace removed. ja readings are hiragana.
"""

from __future__ import annotations

import re
import unicodedata

Lang = str  # one of "ja" | "yue" | "cmn"

_WS_RE = re.compile(r"\s+")

# OpenCC converters are lazy so importing this module never touches disk/data files.
_t2s_converter = None
_s2t_converter = None


def _t2s(s: str) -> str:
    global _t2s_converter
    if _t2s_converter is None:
        from opencc import OpenCC

        _t2s_converter = OpenCC("t2s")
    return _t2s_converter.convert(s)


def to_traditional(s: str) -> str:
    """Simplified -> Traditional (idempotent on Traditional input).

    Used only to feed pycantonese, whose jyutping dictionary is Traditional-based: it
    returns no reading for Simplified characters (该 vs 該). This does NOT affect what we
    store as text_norm (always Simplified via t2s).
    """
    global _s2t_converter
    if _s2t_converter is None:
        from opencc import OpenCC

        _s2t_converter = OpenCC("s2t")
    return _s2t_converter.convert(s)


def nfkc(s: str) -> str:
    return unicodedata.normalize("NFKC", s)


def collapse_whitespace(s: str) -> str:
    """Collapse whitespace runs to a single space and trim (matches web collapseWhitespace)."""
    return _WS_RE.sub(" ", s).strip()


def normalize_text(s: str, lang: Lang) -> str:
    """Normalize identically to the worker/web ``segments.text_norm`` contract."""
    base = collapse_whitespace(nfkc(s))
    if lang in ("cmn", "yue"):
        return _t2s(base)
    return base


# Katakana block that the web's toHiragana shifts. Note the long-vowel mark ー (U+30FC)
# and middle dot are intentionally OUTSIDE this range and pass through unchanged, exactly
# as in web/src/lib/normalize.ts.
_KATAKANA_START = 0x30A1
_KATAKANA_END = 0x30F6


def to_hiragana(s: str) -> str:
    """Convert katakana (U+30A1..U+30F6) to hiragana; leave everything else untouched."""
    out = []
    for ch in s:
        code = ord(ch)
        if _KATAKANA_START <= code <= _KATAKANA_END:
            out.append(chr(code - 0x60))
        else:
            out.append(ch)
    return "".join(out)


def canon_reading(s: str) -> str:
    """Canonical reading form: lowercase, all whitespace removed (matches web canonReading)."""
    return _WS_RE.sub("", s.lower())
