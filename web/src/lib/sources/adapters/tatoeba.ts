import { getJson, ISO3, type SourceAdapter } from "../base";
import type { UsageResult } from "../../types";

// Tatoeba (ja/yue/cmn): sentences with optional audio. https://en.wiki.tatoeba.org/articles/show/api
// api_v0/search returns results with translations (nested arrays) and audios.
type TTranslation = { text?: string; lang?: string };
type TResult = {
  id?: number;
  text?: string;
  translations?: TTranslation[][];
  audios?: { id?: number }[];
};
type TResponse = { results?: TResult[] };

const MAX = 6;

function firstEnglish(translations?: TTranslation[][]): string | undefined {
  for (const group of translations ?? []) {
    for (const t of group ?? []) {
      if (t.lang === "eng" && t.text) return t.text;
    }
  }
  // fall back to any translation
  for (const group of translations ?? []) {
    for (const t of group ?? []) {
      if (t.text) return t.text;
    }
  }
  return undefined;
}

export const tatoeba: SourceAdapter = {
  name: "tatoeba",
  supports: () => true,
  async fetch(query, lang, signal) {
    const url =
      `https://tatoeba.org/en/api_v0/search?query=${encodeURIComponent(query)}` +
      `&from=${ISO3[lang]}&sort=relevance`;
    const json = await getJson<TResponse>(url, signal);
    const out: UsageResult[] = [];
    for (const r of json.results ?? []) {
      if (!r.text) continue;
      const hasAudio = (r.audios?.length ?? 0) > 0;
      out.push({
        text: r.text,
        translation: firstEnglish(r.translations),
        media:
          hasAudio && r.id
            ? { kind: "audio_url", url: `https://tatoeba.org/en/audio/download/${r.id}` }
            : { kind: "none" },
        source: "tatoeba",
        trustTier: 4,
        attributionUrl: r.id ? `https://tatoeba.org/en/sentences/show/${r.id}` : "https://tatoeba.org",
        language: lang,
      });
      if (out.length >= MAX) break;
    }
    return out;
  },
};
