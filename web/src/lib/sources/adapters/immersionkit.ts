import { getJson, type SourceAdapter } from "../base";
import type { UsageResult } from "../../types";

// Immersion Kit (ja): undocumented, rate-limited; degrade silently on any error.
// https://www.immersionkit.com/  —  api.immersionkit.com/look_up_dictionary?keyword=...
// Response shape (best-effort): { data: [ { examples: [ { sentence, translation, sound, ... } ] } ] }
type IKExample = {
  sentence?: string;
  translation?: string;
  sound?: string;
  sound_url?: string;
  image?: string;
};
type IKResponse = { data?: { examples?: IKExample[] }[] };

const MAX = 6;

export const immersionKit: SourceAdapter = {
  name: "immersionkit",
  supports: (lang) => lang === "ja",
  async fetch(query, _lang, signal) {
    const url = `https://api.immersionkit.com/look_up_dictionary?keyword=${encodeURIComponent(query)}`;
    const json = await getJson<IKResponse>(url, signal);
    const examples = (json.data ?? []).flatMap((d) => d.examples ?? []);
    const out: UsageResult[] = [];
    for (const ex of examples) {
      if (!ex.sentence) continue;
      const audio = ex.sound ?? ex.sound_url;
      out.push({
        text: ex.sentence,
        translation: ex.translation,
        media: audio ? { kind: "audio_url", url: audio } : { kind: "none" },
        source: "immersionkit",
        trustTier: 4,
        attributionUrl: `https://www.immersionkit.com/dictionary?keyword=${encodeURIComponent(query)}`,
        language: "ja",
      });
      if (out.length >= MAX) break;
    }
    return out;
  },
};
