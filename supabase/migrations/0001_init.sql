-- hearsay :: 0001_init
-- Core schema. See docs/HANDOFF.md section 6.
--
-- A few additions beyond the handoff's SQL, all backward compatible and noted inline:
--   * segment_tokens.lemma_reading  -- reading of the dictionary form (ja), so a kana
--                                      query matches every conjugation (golden test たべる↔食べる).
--   * videos.trust_tier_override    -- per-video trust downgrade for the yue quality gate (section 9a).
--   * videos.notes                  -- free-text notes (quality-gate logging, deepening summaries).

create extension if not exists pgroonga;

create type lang as enum ('ja', 'yue', 'cmn');
create type transcript_source as enum
  ('manual_captions', 'auto_captions', 'asr_groq_whisper', 'asr_sensevoice');
create type job_status as enum ('queued', 'running', 'done', 'failed');
create type job_type as enum ('index_channel', 'index_video', 'deepen_word');

create table channels (
  id uuid primary key default gen_random_uuid(),
  yt_channel_id text unique not null,
  title text not null,
  language lang not null,
  trust_tier smallint not null default 2,    -- section 7 baseline; deepening creates tier 3
  active boolean not null default true,       -- inactive channels are not bulk-indexed
  notes text,
  created_at timestamptz not null default now()
);

create table videos (
  id uuid primary key default gen_random_uuid(),
  yt_video_id text unique not null,
  channel_id uuid not null references channels(id),
  language lang not null,
  title text,
  duration_s integer,
  transcript_source transcript_source,
  status text not null default 'pending'
    check (status in ('pending', 'indexed', 'failed', 'skipped')),
  trust_tier_override smallint,               -- section 9a: yue quality-gate downgrade
  error text,
  notes text,
  indexed_at timestamptz,
  created_at timestamptz not null default now()
);

create table segments (
  id bigint generated always as identity primary key,
  video_id uuid not null references videos(id) on delete cascade,
  idx integer not null,          -- position within the video; neighbors are idx-1 / idx+1
  start_ms integer not null,
  end_ms integer not null,
  language lang not null,
  text text not null,            -- display text exactly as transcribed
  text_norm text not null,       -- matching text, see normalization rules (section 6)
  unique (video_id, idx)
);
create index ix_segments_text_norm on segments using pgroonga (text_norm);
create index ix_segments_video on segments (video_id, idx);

create table segment_tokens (
  segment_id bigint not null references segments(id) on delete cascade,
  token_idx integer not null,
  language lang not null,
  surface text not null,
  lemma text not null,           -- ja: dictionary form from tokenizer; yue/cmn: same as surface
  reading text,                  -- ja: hiragana; cmn: pinyin with tone numbers; yue: jyutping
  lemma_reading text,            -- ja: reading of the dictionary form (kana query -> lemma match)
  pos text,
  primary key (segment_id, token_idx)
);
create index ix_tokens_lemma on segment_tokens (language, lemma);
create index ix_tokens_surface on segment_tokens (language, surface);
create index ix_tokens_reading on segment_tokens (language, reading);
create index ix_tokens_lemma_reading on segment_tokens (language, lemma_reading);
create index ix_tokens_segment on segment_tokens (segment_id);

create table saved_words (
  id uuid primary key default gen_random_uuid(),
  word text not null,
  language lang not null,
  notes text,
  created_at timestamptz not null default now(),
  unique (word, language)
);

create table search_log (
  id bigint generated always as identity primary key,
  query text not null,
  language text not null,
  corpus_hits integer not null,
  created_at timestamptz not null default now()
);
create index ix_search_log_created on search_log (created_at desc);

create table jobs (
  id uuid primary key default gen_random_uuid(),
  type job_type not null,
  payload jsonb not null,        -- index_channel: {yt_channel_id, limit?}
                                 -- index_video:   {yt_video_id}
                                 -- deepen_word:   {word, language}
  status job_status not null default 'queued',
  attempts integer not null default 0,
  error text,
  result jsonb,                  -- summary written on completion (videos checked/indexed/segments added)
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create index ix_jobs_status_created on jobs (status, created_at);

create table external_cache (
  cache_key text primary key,    -- sha256(source || language || normalized query)
  source text not null,
  response jsonb not null,
  fetched_at timestamptz not null default now()
);
