// Shared types. The DB row shapes mirror supabase/migrations/0001_init.sql.

export type Lang = "ja" | "yue" | "cmn";
export const LANGS: Lang[] = ["ja", "yue", "cmn"];
export const LANG_LABEL: Record<Lang, string> = {
  ja: "Japanese",
  yue: "Cantonese",
  cmn: "Mandarin",
};

export type TranscriptSource =
  | "manual_captions"
  | "auto_captions"
  | "asr_groq_whisper"
  | "asr_sensevoice";

export type JobStatus = "queued" | "running" | "done" | "failed";
export type JobType = "index_channel" | "index_video" | "deepen_word";

export interface Channel {
  id: string;
  yt_channel_id: string;
  title: string;
  language: Lang;
  trust_tier: number;
  active: boolean;
  notes: string | null;
  created_at: string;
}

export interface Video {
  id: string;
  yt_video_id: string;
  channel_id: string;
  language: Lang;
  title: string | null;
  duration_s: number | null;
  transcript_source: TranscriptSource | null;
  status: "pending" | "indexed" | "failed" | "skipped";
  trust_tier_override: number | null;
  error: string | null;
  notes: string | null;
  indexed_at: string | null;
  created_at: string;
}

export interface Job {
  id: string;
  type: JobType;
  payload: Record<string, unknown>;
  status: JobStatus;
  attempts: number;
  error: string | null;
  result: Record<string, unknown> | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface SavedWord {
  id: string;
  word: string;
  language: Lang;
  notes: string | null;
  created_at: string;
}

/** Raw row returned by the corpus_search RPC (0003_search.sql). */
export interface CorpusSearchRow {
  segment_id: number;
  video_id: string;
  idx: number;
  start_ms: number;
  end_ms: number;
  language: Lang;
  seg_text: string;
  text_norm: string;
  match_type: "lemma" | "reading" | "phrase";
  matched_token_idx: number | null;
  matched_surface: string | null;
  n_tokens: number;
  yt_video_id: string;
  video_title: string | null;
  transcript_source: TranscriptSource | null;
  channel_id: string;
  channel_title: string;
  effective_tier: number;
}

/** A neighbor transcript line (idx-1 / idx+1) shown muted around a hit. */
export interface NeighborLine {
  idx: number;
  text: string;
  start_ms: number;
}

/** One token of a hit segment, for furigana (ja) / pinyin / jyutping rendering. */
export interface ResultToken {
  surface: string;
  reading: string | null;
}

/** A ranked corpus hit as delivered to the UI. */
export interface CorpusResult {
  segmentId: number;
  language: Lang;
  ytVideoId: string;
  videoTitle: string | null;
  channelTitle: string;
  startMs: number;
  endMs: number;
  text: string;
  matchType: "lemma" | "reading" | "phrase";
  trustTier: number;
  transcriptSource: TranscriptSource | null;
  /** Character span [start, end) of the matched substring in `text`, if locatable. */
  highlight: [number, number] | null;
  /** Ordered tokens for the reading line (ruby for ja, pinyin/jyutping for zh). */
  tokens: ResultToken[];
  /** Whole-segment romaji (ja only), for readers who prefer it over kana. */
  romaji: string | null;
  prev: NeighborLine | null;
  next: NeighborLine | null;
}

/** Section 11 external-source interface. Corpus results also conform via `source: 'corpus'`. */
export interface UsageResult {
  text: string;
  translation?: string;
  media:
    | { kind: "youtube"; videoId: string; startS: number; endS?: number }
    | { kind: "audio_url"; url: string }
    | { kind: "none" };
  source: "corpus" | "immersionkit" | "nadeshiko" | "filmot" | "tatoeba";
  trustTier: number; // externals are always 4
  attributionUrl: string;
  reading?: string;
  language?: Lang;
  /** Freeform label, e.g. Filmot's video upload date (section 11). */
  note?: string;
}

/** Response shape of GET /api/search. */
export interface SearchResponse {
  query: string;
  lang: Lang | "all";
  /** Corpus results grouped by language (single key unless lang=all). */
  corpus: Partial<Record<Lang, CorpusResult[]>>;
  corpusHits: number;
  external: UsageResult[];
  suggestDeepening: boolean;
  reading: string | null;
  /** True when the corpus query failed and only external results (if any) are present. */
  corpusError?: boolean;
  /** When an English query was translated to Japanese words, the words searched (+ hit counts). */
  translatedTo?: { word: string; reading: string; hits: number }[];
}
