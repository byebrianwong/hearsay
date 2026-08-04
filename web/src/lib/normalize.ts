import { Converter } from "opencc-js";
import { toHiragana as romajiToHiragana } from "wanakana";
import type { Lang } from "./types";

// Normalization must match the worker's text_norm exactly (HANDOFF section 6):
//   * all languages: Unicode NFKC, collapse whitespace runs
//   * cmn / yue: additionally OpenCC t2s (Traditional -> Simplified) for matching only
//   * ja: NFKC only (never t2s)
//
// Reading canonical form (matched against segment_tokens.reading, which the worker stores
// in this same form): lowercase ASCII, tone numbers kept, spaces removed. ja readings are
// hiragana with no spaces. The UI re-spaces pinyin/jyutping for display via prettifyReading.

let _t2s: ((s: string) => string) | null = null;
function t2s(s: string): string {
  if (!_t2s) _t2s = Converter({ from: "t", to: "cn" });
  return _t2s(s);
}

export function nfkc(s: string): string {
  return s.normalize("NFKC");
}

function collapseWhitespace(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

/** Normalize a string identically to the worker's segments.text_norm. */
export function normalizeText(s: string, lang: Lang): string {
  const base = collapseWhitespace(nfkc(s));
  return lang === "cmn" || lang === "yue" ? t2s(base) : base;
}

const KATAKANA_START = 0x30a1;
const KATAKANA_END = 0x30f6;

/** Convert katakana to hiragana so kana queries match stored hiragana readings. */
export function toHiragana(s: string): string {
  let out = "";
  for (const ch of s) {
    const code = ch.codePointAt(0)!;
    out +=
      code >= KATAKANA_START && code <= KATAKANA_END
        ? String.fromCodePoint(code - 0x60)
        : ch;
  }
  return out;
}

const KANA_RE = /^[\p{Script=Hiragana}\p{Script=Katakana}ー\s]+$/u;
// Tested against the canonical (space-stripped) form, so syllables may be concatenated:
// "m4 goi1" and "m4goi1" both canonicalize to "m4goi1".
const JYUTPING_RE = /^([a-z]+[1-6])+$/;
const PINYIN_RE = /^([a-zü]+[1-5])+$/;

/** Canonical reading form: lowercase, no spaces (matches segment_tokens.reading). */
function canonReading(s: string): string {
  return s.toLowerCase().replace(/\s+/g, "");
}

/**
 * If the query looks like a reading (kana / jyutping / toned pinyin), return its canonical
 * form for a reading lookup; otherwise null. Section 8 step 4.
 */
export function detectReading(rawQuery: string, lang: Lang): string | null {
  const q = collapseWhitespace(nfkc(rawQuery));
  if (lang === "ja") {
    // Require at least one kana char (avoid treating a bare "ー" or spaces as a reading).
    if (KANA_RE.test(q) && /\p{Script=Hiragana}|\p{Script=Katakana}/u.test(q)) {
      return canonReading(toHiragana(q));
    }
    // Romaji (wapuro) input: "obaachan" -> おばあちゃん. wanakana handles long vowels,
    // small kana, っ / ん. Accept only a clean full conversion (no leftover latin), so a
    // random latin string doesn't get treated as a reading.
    if (/^[a-z][a-z'\- ]*$/i.test(q)) {
      const kana = romajiToHiragana(q.toLowerCase());
      if (/\p{Script=Hiragana}/u.test(kana) && !/[a-z]/i.test(kana)) {
        return canonReading(kana);
      }
    }
    return null;
  }
  if (lang === "yue") {
    const canon = canonReading(q);
    return JYUTPING_RE.test(canon) ? canon : null;
  }
  if (lang === "cmn") {
    const canon = canonReading(q).replace(/v/g, "ü");
    return PINYIN_RE.test(canon) ? canon : null;
  }
  return null;
}

/** Re-space a canonical pinyin/jyutping reading for display (space after each tone digit). */
export function prettifyReading(reading: string, lang: Lang): string {
  if (lang === "ja") return reading;
  return reading.replace(/([1-6])(?=[a-zü])/g, "$1 ").trim();
}

/**
 * True when the query is an English word to be translated (ja only, for now): all-latin, but
 * NOT clean romaji (a real English word leaves stray latin when run through romaji->kana, e.g.
 * "grandma" -> "gらんdま", whereas "obaachan" converts cleanly). Kana/kanji queries are excluded.
 */
export function isEnglishQuery(rawQuery: string, lang: Lang): boolean {
  if (lang !== "ja") return false;
  const q = collapseWhitespace(nfkc(rawQuery));
  if (!/^[a-z][a-z'\- ]*$/i.test(q)) return false;
  return detectReading(q, "ja") === null;
}
