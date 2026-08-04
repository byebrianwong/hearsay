// English -> Japanese word lookup, so a search like "grandma" (lang=ja) can find clips of the
// actual Japanese words (おばあちゃん, ばあちゃん, 祖母, …). Server-side, fail-soft: any error or
// timeout returns [] and the search simply finds nothing rather than erroring.
//
// Uses Jisho.org's public API (the same open EDRDG/JMdict data). Not YouTube — this is a text
// dictionary, consistent with the phase-2 external-source pattern.

export type DictWord = { word: string; reading: string };

type JishoJapanese = { word?: string; reading?: string };
type JishoEntry = { japanese?: JishoJapanese[]; is_common?: boolean };
type JishoResponse = { data?: JishoEntry[] };

const TIMEOUT_MS = 3000;
const MAX_WORDS = 6;

/** Look up the Japanese words for an English query. Returns headword + kana reading. */
export async function lookupJapanese(english: string): Promise<DictWord[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://jisho.org/api/v1/search/words?keyword=${encodeURIComponent(english)}`,
      { signal: controller.signal, headers: { accept: "application/json" } },
    );
    if (!res.ok) return [];
    const json = (await res.json()) as JishoResponse;
    const out: DictWord[] = [];
    const seen = new Set<string>();
    // Jisho ranks common/relevant entries first; keep that order.
    for (const entry of json.data ?? []) {
      const jp = entry.japanese?.[0];
      if (!jp) continue;
      const reading = jp.reading ?? jp.word;
      const word = jp.word ?? jp.reading;
      if (!word || !reading || seen.has(reading)) continue;
      seen.add(reading);
      out.push({ word, reading });
      if (out.length >= MAX_WORDS) break;
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
