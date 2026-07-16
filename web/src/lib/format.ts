import type { Lang, TranscriptSource } from "./types";

/** Embed window (HANDOFF section 12): pad start by -1s (min 0), end by +2s. */
export function embedWindow(startMs: number, endMs: number): { startS: number; endS: number } {
  const startS = Math.max(0, Math.floor(startMs / 1000) - 1);
  const endS = Math.ceil(endMs / 1000) + 2;
  return { startS, endS };
}

/** "Open on YouTube at timestamp" link. */
export function youtubeTimestampUrl(videoId: string, startMs: number): string {
  const t = Math.max(0, Math.floor(startMs / 1000));
  return `https://youtu.be/${videoId}?t=${t}`;
}

export function msToClock(ms: number): string {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function tierLabel(tier: number): string {
  switch (tier) {
    case 1:
      return "Tier 1 · manual captions";
    case 2:
      return "Tier 2 · ASR";
    case 3:
      return "Tier 3 · auto/discovered";
    case 4:
      return "Tier 4 · external";
    default:
      return `Tier ${tier}`;
  }
}

export function transcriptSourceLabel(src: TranscriptSource | null): string | null {
  switch (src) {
    case "manual_captions":
      return "manual captions";
    case "auto_captions":
      return "auto captions";
    case "asr_groq_whisper":
      return "ASR (Groq)";
    case "asr_sensevoice":
      return "ASR (SenseVoice)";
    default:
      return null;
  }
}

/** Does a string contain a CJK ideograph (used to decide whether ja tokens need furigana). */
export function hasKanji(s: string): boolean {
  return /[一-鿿㐀-䶿]/u.test(s);
}

export function readingSpace(reading: string, lang: Lang): string {
  if (lang === "ja") return reading;
  // pinyin / jyutping: space after each tone digit for legibility
  return reading.replace(/([1-6])(?=[a-zü])/g, "$1 ").trim();
}
