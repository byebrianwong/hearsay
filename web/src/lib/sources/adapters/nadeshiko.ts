import { getJson, type SourceAdapter } from "../base";
import type { UsageResult } from "../../types";

// Nadeshiko (ja): documented API with a Bearer key (150 req/min, 5000/month).
// https://nadeshiko.co/docs/api/index.html
// Key-gated: with no NADESHIKO_API_KEY the adapter no-ops. The exact endpoint/field names
// below are best-effort; verify against the live docs if results don't appear. Fail-soft.
type NDSentence = {
  content_jp?: string;
  content_en?: string;
  segment_info?: { content_jp?: string; content_en?: string };
  media_info?: { path_audio?: string; path_video?: string };
  id?: string | number;
};
type NDResponse = { sentences?: NDSentence[]; data?: NDSentence[]; results?: NDSentence[] };

const MAX = 6;

export const nadeshiko: SourceAdapter = {
  name: "nadeshiko",
  supports: (lang) => lang === "ja",
  async fetch(query, _lang, signal) {
    const key = process.env.NADESHIKO_API_KEY;
    if (!key) return [];
    const url = `https://api.nadeshiko.co/api/v1/search?query=${encodeURIComponent(query)}&limit=${MAX}`;
    const json = await getJson<NDResponse>(url, signal, { authorization: `Bearer ${key}` });
    const rows = json.sentences ?? json.data ?? json.results ?? [];
    const out: UsageResult[] = [];
    for (const s of rows) {
      const text = s.content_jp ?? s.segment_info?.content_jp;
      if (!text) continue;
      const audio = s.media_info?.path_audio;
      out.push({
        text,
        translation: s.content_en ?? s.segment_info?.content_en,
        media: audio ? { kind: "audio_url", url: audio } : { kind: "none" },
        source: "nadeshiko",
        trustTier: 4,
        attributionUrl: `https://nadeshiko.co/search?query=${encodeURIComponent(query)}`,
        language: "ja",
      });
      if (out.length >= MAX) break;
    }
    return out;
  },
};
