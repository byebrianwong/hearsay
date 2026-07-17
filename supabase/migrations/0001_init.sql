-- hearsay :: 0001_init
-- Core schema. See docs/HANDOFF.md section 6.
--
-- Everything lives in a dedicated `hearsay` schema so this app can share a Supabase project
-- with other apps without colliding on generic names (jobs/videos/channels/lang/ping/...).
-- To remove hearsay entirely later: `drop schema hearsay cascade;`.
--
-- A custom schema grants nothing to the API roles by default, so grants are explicit below.
-- After deploying, add `hearsay` to the project's exposed schemas (Dashboard → Project
-- Settings → API → Exposed schemas) so PostgREST serves it. See docs/SETUP.md.
--
-- Additions beyond the handoff's SQL, all noted inline:
--   * segment_tokens.lemma_reading  -- reading of the dictionary form (ja), kana query match
--   * videos.trust_tier_override    -- per-video trust downgrade for the yue quality gate
--   * videos.notes                  -- quality-gate logging / deepening summaries

create extension if not exists pgroonga;

create schema if not exists hearsay;
grant usage on schema hearsay to anon, authenticated, service_role;

create type hearsay.lang as enum ('ja', 'yue', 'cmn');
create type hearsay.transcript_source as enum
  ('manual_captions', 'auto_captions', 'asr_groq_whisper', 'asr_sensevoice');
create type hearsay.job_status as enum ('queued', 'running', 'done', 'failed');
create type hearsay.job_type as enum ('index_channel', 'index_video', 'deepen_word');

create table hearsay.channels (
  id uuid primary key default gen_random_uuid(),
  yt_channel_id text unique not null,
  title text not null,
  language hearsay.lang not null,
  trust_tier smallint not null default 2,    -- section 7 baseline; deepening creates tier 3
  active boolean not null default true,       -- inactive channels are not bulk-indexed
  notes text,
  created_at timestamptz not null default now()
);

create table hearsay.videos (
  id uuid primary key default gen_random_uuid(),
  yt_video_id text unique not null,
  channel_id uuid not null references hearsay.channels(id),
  language hearsay.lang not null,
  title text,
  duration_s integer,
  transcript_source hearsay.transcript_source,
  status text not null default 'pending'
    check (status in ('pending', 'indexed', 'failed', 'skipped')),
  trust_tier_override smallint,               -- section 9a: yue quality-gate downgrade
  error text,
  notes text,
  indexed_at timestamptz,
  created_at timestamptz not null default now()
);

create table hearsay.segments (
  id bigint generated always as identity primary key,
  video_id uuid not null references hearsay.videos(id) on delete cascade,
  idx integer not null,          -- position within the video; neighbors are idx-1 / idx+1
  start_ms integer not null,
  end_ms integer not null,
  language hearsay.lang not null,
  text text not null,            -- display text exactly as transcribed
  text_norm text not null,       -- matching text, see normalization rules (section 6)
  unique (video_id, idx)
);
create index ix_segments_text_norm on hearsay.segments using pgroonga (text_norm);
create index ix_segments_video on hearsay.segments (video_id, idx);

create table hearsay.segment_tokens (
  segment_id bigint not null references hearsay.segments(id) on delete cascade,
  token_idx integer not null,
  language hearsay.lang not null,
  surface text not null,
  lemma text not null,           -- ja: dictionary form; yue/cmn: same as surface
  reading text,                  -- ja: hiragana; cmn: pinyin (tone numbers); yue: jyutping
  lemma_reading text,            -- ja: reading of the dictionary form (kana query -> lemma)
  pos text,
  primary key (segment_id, token_idx)
);
create index ix_tokens_lemma on hearsay.segment_tokens (language, lemma);
create index ix_tokens_surface on hearsay.segment_tokens (language, surface);
create index ix_tokens_reading on hearsay.segment_tokens (language, reading);
create index ix_tokens_lemma_reading on hearsay.segment_tokens (language, lemma_reading);
create index ix_tokens_segment on hearsay.segment_tokens (segment_id);

create table hearsay.saved_words (
  id uuid primary key default gen_random_uuid(),
  word text not null,
  language hearsay.lang not null,
  notes text,
  created_at timestamptz not null default now(),
  unique (word, language)
);

create table hearsay.search_log (
  id bigint generated always as identity primary key,
  query text not null,
  language text not null,
  corpus_hits integer not null,
  created_at timestamptz not null default now()
);
create index ix_search_log_created on hearsay.search_log (created_at desc);

create table hearsay.jobs (
  id uuid primary key default gen_random_uuid(),
  type hearsay.job_type not null,
  payload jsonb not null,        -- index_channel: {yt_channel_id, limit?}
                                 -- index_video:   {yt_video_id}
                                 -- deepen_word:   {word, language}
  status hearsay.job_status not null default 'queued',
  attempts integer not null default 0,
  error text,
  result jsonb,                  -- summary written on completion
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create index ix_jobs_status_created on hearsay.jobs (status, created_at);

create table hearsay.external_cache (
  cache_key text primary key,    -- sha256(source || language || normalized query)
  source text not null,
  response jsonb not null,
  fetched_at timestamptz not null default now()
);

-- Grants. service_role (worker) gets everything and also bypasses RLS. authenticated gets
-- DML on the owner-facing data tables; RLS (0002) restricts rows to the single owner.
grant all on
  hearsay.channels, hearsay.videos, hearsay.segments, hearsay.segment_tokens,
  hearsay.saved_words, hearsay.search_log, hearsay.jobs, hearsay.external_cache
  to service_role;
grant select, insert, update, delete on
  hearsay.channels, hearsay.videos, hearsay.segments, hearsay.segment_tokens,
  hearsay.saved_words, hearsay.search_log, hearsay.jobs, hearsay.external_cache
  to authenticated;
grant usage, select on all sequences in schema hearsay to service_role, authenticated;
