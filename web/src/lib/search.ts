import { toRomaji } from "wanakana";
import type { DbClient } from "./supabase/schema";
import { detectReading, isEnglishQuery, normalizeText } from "./normalize";
import { lookupJapanese } from "./dictionary";
import {
  LANGS,
  type CorpusResult,
  type CorpusSearchRow,
  type Lang,
  type NeighborLine,
  type ResultToken,
} from "./types";

/** Whole-segment romaji (ja) from per-token kana readings; word-separated for readability. */
function segmentRomaji(tokens: ResultToken[], lang: Lang): string | null {
  if (lang !== "ja" || tokens.length === 0) return null;
  const parts = tokens
    .map((t) => toRomaji(t.reading ?? t.surface))
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.join(" ").replace(/\s+([.,!?、。！？])/g, "$1") || null;
}

const RPC_LIMIT = 60; // candidates fetched from corpus_search per language
const DISPLAY_LIMIT = 40; // max results returned to the UI per language
const DIVERSITY_TOP_N = 10; // "at most 3 per channel in the top 10" (section 7)
const DIVERSITY_MAX_PER_CHANNEL = 3;

type NeighborRow = {
  segment_id: number;
  prev_idx: number | null;
  prev_text: string | null;
  prev_start_ms: number | null;
  next_idx: number | null;
  next_text: string | null;
  next_start_ms: number | null;
};

type TokenRow = {
  segment_id: number;
  token_idx: number;
  surface: string;
  reading: string | null;
};

/**
 * Find the [start, end) char span to highlight in the display text.
 * lemma/reading matches highlight the matched token's surface (the actual conjugated form);
 * phrase matches map the normalized-query position back to the display text.
 */
export function computeHighlight(
  row: CorpusSearchRow,
  rawQuery: string,
  normQuery: string,
): [number, number] | null {
  const text = row.seg_text;
  if (row.matched_surface) {
    const i = text.indexOf(row.matched_surface);
    if (i >= 0) return [i, i + row.matched_surface.length];
  }
  const rawTrim = rawQuery.trim();
  const rawAt = rawTrim ? text.indexOf(rawTrim) : -1;
  if (rawAt >= 0) return [rawAt, rawAt + rawTrim.length];
  // Fall back to the normalized index; safe when display and norm lengths align (t2s/NFKC 1:1).
  const normAt = normQuery ? row.text_norm.indexOf(normQuery) : -1;
  if (normAt >= 0 && text.length === row.text_norm.length) {
    return [normAt, normAt + normQuery.length];
  }
  return null;
}

/** Apply the channel-diversity cap: <=3 per channel among the top DIVERSITY_TOP_N. */
export function applyDiversity<T extends { channelId: string }>(rows: T[]): T[] {
  const kept: T[] = [];
  const overflow: T[] = [];
  const perChannel = new Map<string, number>();
  for (const r of rows) {
    const count = perChannel.get(r.channelId) ?? 0;
    if (kept.length < DIVERSITY_TOP_N && count >= DIVERSITY_MAX_PER_CHANNEL) {
      overflow.push(r);
    } else {
      kept.push(r);
      perChannel.set(r.channelId, count + 1);
    }
  }
  return [...kept, ...overflow];
}

/** Search one language's corpus and assemble ranked, neighbor-attached results. */
export async function searchLang(
  supabase: DbClient,
  rawQuery: string,
  lang: Lang,
): Promise<{ results: CorpusResult[]; reading: string | null }> {
  let normQuery = normalizeText(rawQuery, lang);
  const reading = detectReading(rawQuery, lang);
  // Japanese romaji input: also search the kana form as text, so multi-token words like
  // おばあちゃん (= おばあ + ちゃん) match by substring, not only by single-token reading.
  if (lang === "ja" && reading && /[a-z]/i.test(normQuery)) {
    normQuery = reading;
  }
  if (!normQuery && !reading) return { results: [], reading };

  const { data, error } = await supabase.rpc("corpus_search", {
    p_lang: lang,
    p_query_norm: normQuery,
    p_reading: reading,
    p_limit: RPC_LIMIT,
  });
  if (error) throw new Error(`corpus_search(${lang}): ${error.message}`);
  const rows = (data as CorpusSearchRow[] | null) ?? [];
  if (rows.length === 0) return { results: [], reading };

  const segmentIds = rows.map((r) => r.segment_id);

  // Neighbors and per-token readings, each in a single round trip.
  const [neighborsRes, tokensRes] = await Promise.all([
    supabase.rpc("segment_neighbors", { p_segment_ids: segmentIds }),
    supabase
      .from("segment_tokens")
      .select("segment_id, token_idx, surface, reading")
      .in("segment_id", segmentIds)
      .order("token_idx", { ascending: true }),
  ]);

  const neighbors = new Map<number, NeighborRow>();
  for (const n of (neighborsRes.data as NeighborRow[] | null) ?? []) {
    neighbors.set(n.segment_id, n);
  }
  const tokensBySegment = new Map<number, ResultToken[]>();
  for (const t of (tokensRes.data as TokenRow[] | null) ?? []) {
    const list = tokensBySegment.get(t.segment_id) ?? [];
    list.push({ surface: t.surface, reading: t.reading });
    tokensBySegment.set(t.segment_id, list);
  }

  // Pair each result with its channelId so diversity can cap per channel without leaking
  // channelId into the returned CorpusResult.
  const mapped = rows.map((row) => {
    const n = neighbors.get(row.segment_id);
    const prev: NeighborLine | null =
      n && n.prev_idx != null && n.prev_text != null
        ? { idx: n.prev_idx, text: n.prev_text, start_ms: n.prev_start_ms ?? 0 }
        : null;
    const next: NeighborLine | null =
      n && n.next_idx != null && n.next_text != null
        ? { idx: n.next_idx, text: n.next_text, start_ms: n.next_start_ms ?? 0 }
        : null;
    const result: CorpusResult = {
      segmentId: row.segment_id,
      language: row.language,
      ytVideoId: row.yt_video_id,
      videoTitle: row.video_title,
      channelTitle: row.channel_title,
      startMs: row.start_ms,
      endMs: row.end_ms,
      text: row.seg_text,
      matchType: row.match_type,
      trustTier: row.effective_tier,
      transcriptSource: row.transcript_source,
      highlight: computeHighlight(row, rawQuery, normQuery),
      tokens: tokensBySegment.get(row.segment_id) ?? [],
      romaji: segmentRomaji(tokensBySegment.get(row.segment_id) ?? [], row.language),
      prev,
      next,
    };
    return { channelId: row.channel_id, result };
  });

  const diversified = applyDiversity(mapped).slice(0, DISPLAY_LIMIT);
  return { results: diversified.map((m) => m.result), reading };
}

export type CorpusSearchResult = {
  corpus: Partial<Record<Lang, CorpusResult[]>>;
  corpusHits: number;
  reading: string | null;
  translatedTo?: { word: string; reading: string; hits: number }[];
};

/**
 * An English query with lang=ja: translate to Japanese words (Jisho), search the corpus for
 * each, and merge — so "grandma" surfaces clips of おばあちゃん, ばあちゃん, 祖母, … deduped.
 */
async function searchViaEnglish(
  supabase: DbClient,
  english: string,
): Promise<CorpusSearchResult> {
  const words = await lookupJapanese(english);
  if (words.length === 0) {
    return { corpus: {}, corpusHits: 0, reading: null, translatedTo: [] };
  }
  // Search by the READING, not the kanji headword: it matches words written as kanji in the
  // corpus (via reading-match) AND words written in kana (お婆ちゃん's reading おばあちゃん finds
  // the kana おばあちゃん clips, which the rare kanji headword would miss).
  const perWord = await Promise.all(
    words.map((w) =>
      searchLang(supabase, w.reading, "ja").then((r) => ({ w, results: r.results })),
    ),
  );

  const seen = new Set<number>();
  const merged: CorpusResult[] = [];
  const translatedTo: { word: string; reading: string; hits: number }[] = [];
  for (const { w, results } of perWord) {
    translatedTo.push({ word: w.word, reading: w.reading, hits: results.length });
    for (const r of results) {
      if (seen.has(r.segmentId)) continue;
      seen.add(r.segmentId);
      merged.push(r);
    }
  }
  // Show words that actually have clips first; if none do, still show the top translations.
  translatedTo.sort((a, b) => b.hits - a.hits);
  const shown = translatedTo.filter((t) => t.hits > 0);
  const results = merged.slice(0, DISPLAY_LIMIT);
  return {
    corpus: results.length ? { ja: results } : {},
    corpusHits: results.length,
    reading: null,
    translatedTo: (shown.length ? shown : translatedTo.slice(0, 3)),
  };
}

/**
 * Full corpus search. lang="all" runs every language and groups results (section 8.6:
 * kanji-only queries are ambiguous between Japanese and Chinese). An English query with
 * lang=ja is translated to Japanese words first (see searchViaEnglish).
 */
export async function searchCorpus(
  supabase: DbClient,
  rawQuery: string,
  lang: Lang | "all",
): Promise<CorpusSearchResult> {
  if (lang === "ja" && isEnglishQuery(rawQuery, "ja")) {
    return searchViaEnglish(supabase, rawQuery);
  }

  const targets: Lang[] = lang === "all" ? LANGS : [lang];
  const settled = await Promise.all(
    targets.map((l) => searchLang(supabase, rawQuery, l).then((r) => ({ l, ...r }))),
  );

  const corpus: Partial<Record<Lang, CorpusResult[]>> = {};
  let corpusHits = 0;
  let reading: string | null = null;
  for (const s of settled) {
    if (s.results.length > 0) {
      corpus[s.l] = s.results;
      corpusHits += s.results.length;
    }
    if (lang !== "all" && s.reading) reading = s.reading;
  }
  return { corpus, corpusHits, reading };
}
