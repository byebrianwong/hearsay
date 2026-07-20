"""Local SenseVoice-Small ASR backend (optional; preferred for Cantonese).

Requires the heavy ``sensevoice`` extra (``uv sync --extra sensevoice``: funasr + torch +
torchaudio) and downloads the SenseVoice-Small model on first use. The import is lazy and
guarded so the rest of the worker runs without any of this installed.

SenseVoice itself is utterance-level; we pair it with FunASR's FSMN-VAD to get
sentence-sized segments with timestamps. This backend is not exercised by the offline test
suite.
"""

from __future__ import annotations

from functools import lru_cache

# SenseVoice emits rich-text tags like <|en|><|EMO_UNKNOWN|>; strip them for clean text.
_LANG_CODE = {"ja": "ja", "cmn": "zh", "yue": "yue"}


def _missing_dep_message() -> str:
    return (
        "SenseVoice backend requires the optional 'sensevoice' extra. Install it with:\n"
        "    uv sync --extra sensevoice\n"
        "or switch to Groq with ASR_ENGINE=groq."
    )


@lru_cache(maxsize=1)
def _model():
    try:
        from funasr import AutoModel
    except ImportError as e:  # pragma: no cover - optional dep
        raise RuntimeError(_missing_dep_message()) from e

    return AutoModel(
        model="iic/SenseVoiceSmall",
        vad_model="fsmn-vad",
        vad_kwargs={"max_single_segment_time": 15000},
        disable_update=True,
    )


def _clean_text(text: str) -> str:
    from funasr.utils.postprocess_utils import rich_transcription_postprocess

    return rich_transcription_postprocess(text).strip()


def _span_ms(stamp) -> tuple[int, int]:
    """Overall (start_ms, end_ms) from FunASR's ``timestamp``, tolerant of both shapes.

    FunASR may hand back either a flat ``[start_ms, end_ms]`` pair for the whole utterance
    or a list of per-token ``[start_ms, end_ms]`` pairs. Return the span in both cases; a
    missing or unrecognized value yields ``(0, 0)`` so an odd stamp never crashes ingestion.
    """
    if not isinstance(stamp, (list, tuple)) or len(stamp) == 0:
        return (0, 0)
    first = stamp[0]
    try:
        if isinstance(first, (list, tuple)):
            # Nested per-token pairs: span from the first pair's start to the last pair's end.
            return (int(first[0]), int(stamp[-1][-1]))
        if len(stamp) >= 2:  # flat [start, end]
            return (int(stamp[0]), int(stamp[1]))
    except (TypeError, ValueError, IndexError):
        return (0, 0)
    return (0, 0)


def transcribe(audio_path: str, language: str) -> list[dict]:  # pragma: no cover - heavy
    model = _model()
    lang = _LANG_CODE.get(language, "auto")
    results = model.generate(
        input=audio_path,
        language=lang,
        use_itn=True,
        merge_vad=False,
        batch_size_s=60,
    )

    cues: list[dict] = []
    for res in results:
        # With VAD, funasr returns per-utterance items with a 'timestamp' that is either a
        # flat [start_ms, end_ms] pair or a list of per-token pairs; _span_ms handles both.
        stamp = res.get("timestamp") or res.get("time")
        text = _clean_text(res.get("text", ""))
        if not text:
            continue
        start_ms, end_ms = _span_ms(stamp)
        cues.append({"start_ms": start_ms, "end_ms": end_ms, "text": text})
    return cues
