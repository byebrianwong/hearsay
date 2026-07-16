"""Merge caption cues / ASR segments into search-sized chunks.

Pure, side-effect-free (HANDOFF section 9.3): fold a list of ``(start_ms, end_ms, text)``
cues into merged segments of **3 to 15 seconds**, preferring to break at sentence-final
punctuation 。？！. Each output segment carries ``idx`` (position), ``start_ms`` (first
merged cue), ``end_ms`` (last merged cue) and merged display ``text``.

Bounds are best-effort: a single cue longer than the max becomes its own (over-long)
segment, and a trailing remainder shorter than the min is kept rather than padded — we
never invent or drop audio.
"""

from __future__ import annotations

from collections import namedtuple

Cue = namedtuple("Cue", ["start_ms", "end_ms", "text"])

MIN_MS = 3_000
MAX_MS = 15_000
SENTENCE_FINAL = ("。", "？", "！")


def _as_cue(c) -> Cue:
    if isinstance(c, Cue):
        return c
    if isinstance(c, dict):
        return Cue(int(c["start_ms"]), int(c["end_ms"]), c["text"])
    # assume a (start_ms, end_ms, text) sequence
    start_ms, end_ms, text = c
    return Cue(int(start_ms), int(end_ms), text)


def _ends_sentence(text: str) -> bool:
    stripped = (text or "").rstrip()
    return bool(stripped) and stripped[-1] in SENTENCE_FINAL


def merge_cues(cues, min_ms: int = MIN_MS, max_ms: int = MAX_MS) -> list[dict]:
    """Merge cues into 3-15s segments, splitting on sentence-final punctuation."""
    segments: list[dict] = []
    buf: list[Cue] = []
    buf_start: int | None = None

    def flush() -> None:
        nonlocal buf, buf_start
        if not buf:
            return
        text = "".join((c.text or "").strip() for c in buf).strip()
        segments.append(
            {
                "idx": len(segments),
                "start_ms": buf_start,
                "end_ms": buf[-1].end_ms,
                "text": text,
            }
        )
        buf = []
        buf_start = None

    for raw in cues:
        cue = _as_cue(raw)
        # Skip structurally invalid cues rather than corrupt timing.
        if cue.text is None or cue.end_ms < cue.start_ms:
            continue

        if not buf:
            buf = [cue]
            buf_start = cue.start_ms
        else:
            cur_dur = buf[-1].end_ms - buf_start
            would_dur = cue.end_ms - buf_start
            if cur_dur >= max_ms:
                # Buffer already at/over the ceiling — close it before adding.
                flush()
                buf = [cue]
                buf_start = cue.start_ms
            elif would_dur > max_ms and cur_dur >= min_ms:
                # Adding would overflow and the buffer is already long enough — close it.
                flush()
                buf = [cue]
                buf_start = cue.start_ms
            else:
                # Either it still fits, or the buffer is too short to stand alone yet.
                buf.append(cue)

        # Prefer to break at a sentence boundary once the buffer is long enough.
        if _ends_sentence(buf[-1].text) and (buf[-1].end_ms - buf_start) >= min_ms:
            flush()

    flush()
    return segments
