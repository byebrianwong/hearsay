"""Cantonese quality gate (HANDOFF section 9a).

Hong Kong subtitles are usually Standard Written Chinese even when the audio is spoken
Cantonese, and Cantonese ASR can silently produce SWC or garbage. After transcription we
count Cantonese-specific characters per 100 tokens; a near-zero rate on conversational
content means the transcript does not reflect spoken Cantonese, so the video is downgraded
(``videos.trust_tier_override = 3``) and logged for review — never deleted.
"""

from __future__ import annotations

# Cantonese-specific characters that rarely appear in Standard Written Chinese.
MARKER_CHARS = frozenset("唔嘅咗喺嚟冇啲嗰")

# Below this rate (marker chars per 100 tokens) a "conversational" transcript is treated
# as SWC/garbage. Real spoken Cantonese runs well above this; SWC runs at ~0.
DEFAULT_THRESHOLD = 1.0

# Do not judge very short clips — too little signal to call it SWC.
DEFAULT_MIN_TOKENS = 10


def count_marker_chars(text: str) -> int:
    """Total occurrences of Cantonese-specific marker characters in ``text``."""
    return sum(1 for ch in text if ch in MARKER_CHARS)


def marker_rate(text: str, n_tokens: int) -> float:
    """Marker characters per 100 tokens (0.0 when there are no tokens)."""
    if n_tokens <= 0:
        return 0.0
    return count_marker_chars(text) / n_tokens * 100.0


def is_swc_or_garbage(
    text: str,
    n_tokens: int,
    *,
    threshold: float = DEFAULT_THRESHOLD,
    min_tokens: int = DEFAULT_MIN_TOKENS,
) -> bool:
    """True when a transcript that should be conversational Cantonese looks like SWC/garbage.

    Returns False for clips too short to judge (``n_tokens < min_tokens``).
    """
    if n_tokens < min_tokens:
        return False
    return marker_rate(text, n_tokens) < threshold
