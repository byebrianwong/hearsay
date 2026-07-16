import { getJson, type SourceAdapter } from "../base";
import type { Lang, UsageResult } from "../../types";

// Filmot (all langs): YouTube caption search via RapidAPI. Key-gated on RAPIDAPI_KEY.
// https://rapidapi.com/jopik1/api/filmot-tube-metadata-archive
// Its index may not cover uploads after mid-2024, so treat as supplementary and label
// results with the upload date. Endpoint/fields are best-effort; fail-soft.
const HOST = "filmot-tube-metadata-archive.p.rapidapi.com";

// Filmot indexes caption language (ISO 639-1). Cantonese captions are typically Chinese.
const FILMOT_LANG: Record<Lang, string> = { ja: "ja", cmn: "zh", yue: "zh" };

type FilmotHit = { ss?: number; to?: number; term?: string };
type FilmotVideo = {
  id?: string;
  title?: string;
  uploaddate?: string;
  channelname?: string;
  hits?: FilmotHit[];
};

const MAX = 6;

export const filmot: SourceAdapter = {
  name: "filmot",
  supports: () => true,
  async fetch(query, lang, signal) {
    const key = process.env.RAPIDAPI_KEY;
    if (!key) return [];
    const url =
      `https://${HOST}/getsubtitlesearch/?query=${encodeURIComponent(query)}` +
      `&lang=${FILMOT_LANG[lang]}&limit=${MAX}`;
    const json = await getJson<FilmotVideo[] | { videos?: FilmotVideo[] }>(url, signal, {
      "x-rapidapi-key": key,
      "x-rapidapi-host": HOST,
    });
    const videos = Array.isArray(json) ? json : (json.videos ?? []);
    const out: UsageResult[] = [];
    for (const v of videos) {
      if (!v.id) continue;
      const hit = v.hits?.[0];
      const startS = typeof hit?.ss === "number" ? hit.ss : 0;
      out.push({
        text: hit?.term ?? v.title ?? query,
        media: { kind: "youtube", videoId: v.id, startS, endS: hit?.to },
        source: "filmot",
        trustTier: 4,
        attributionUrl: `https://youtu.be/${v.id}?t=${Math.floor(startS)}`,
        language: lang,
        note: [v.channelname, v.uploaddate && `uploaded ${v.uploaddate}`]
          .filter(Boolean)
          .join(" · "),
      });
      if (out.length >= MAX) break;
    }
    return out;
  },
};
