-- hearsay :: 0003_search
-- Corpus search + stats + neighbor RPCs (in the hearsay schema). See HANDOFF sections 7-8.
--
-- corpus_search merges three strategies per segment, keeping the strongest match:
--   match_rank: lemma/surface = 0, reading = 1, phrase = 2   (rule 1: lemma beats substring)
-- effective_tier encodes section 7 from (channel trust, transcript source, override).
-- matched_surface is the matched token's surface (null for phrase) so the UI can highlight
-- the conjugated form. Channel-diversity cap (<=3/channel in top 10) is applied in TypeScript.
--
-- These are SECURITY INVOKER: they read RLS-protected tables, so a non-owner caller simply
-- gets no rows. search_path is intentionally left to the caller so PGroonga's &@ operator
-- (in the extensions/public search path) resolves; hearsay tables are fully qualified.

create or replace function hearsay.corpus_search(
  p_lang hearsay.lang,
  p_query_norm text,
  p_reading text default null,
  p_limit int default 60
)
returns table (
  segment_id bigint,
  video_id uuid,
  idx int,
  start_ms int,
  end_ms int,
  language hearsay.lang,
  seg_text text,
  text_norm text,
  match_type text,
  matched_token_idx int,
  matched_surface text,
  n_tokens int,
  yt_video_id text,
  video_title text,
  transcript_source hearsay.transcript_source,
  channel_id uuid,
  channel_title text,
  effective_tier smallint
)
language sql
stable
as $$
  with tok as (
    select distinct on (st.segment_id)
           st.segment_id,
           st.token_idx as matched_token_idx,
           st.surface as matched_surface,
           'lemma'::text as match_type,
           0 as match_rank
    from hearsay.segment_tokens st
    where st.language = p_lang
      and (st.lemma = p_query_norm or st.surface = p_query_norm)
    order by st.segment_id, st.token_idx
  ),
  reading_match as (
    select distinct on (st.segment_id)
           st.segment_id,
           st.token_idx as matched_token_idx,
           st.surface as matched_surface,
           'reading'::text as match_type,
           1 as match_rank
    from hearsay.segment_tokens st
    where p_reading is not null
      and st.language = p_lang
      and (st.reading = p_reading or st.lemma_reading = p_reading)
    order by st.segment_id, st.token_idx
  ),
  phrase as (
    select s.id as segment_id,
           null::int as matched_token_idx,
           null::text as matched_surface,
           'phrase'::text as match_type,
           2 as match_rank
    from hearsay.segments s
    where s.language = p_lang
      and length(p_query_norm) > 0
      and s.text_norm &@ p_query_norm
      and position(p_query_norm in s.text_norm) > 0
  ),
  candidates as (
    select segment_id, matched_token_idx, matched_surface, match_type, match_rank from tok
    union all
    select segment_id, matched_token_idx, matched_surface, match_type, match_rank from reading_match
    union all
    select segment_id, matched_token_idx, matched_surface, match_type, match_rank from phrase
  ),
  best as (
    select distinct on (segment_id)
      segment_id, matched_token_idx, matched_surface, match_type, match_rank
    from candidates
    order by segment_id, match_rank
  )
  select
    s.id as segment_id,
    s.video_id,
    s.idx,
    s.start_ms,
    s.end_ms,
    s.language,
    s.text as seg_text,
    s.text_norm,
    b.match_type,
    b.matched_token_idx,
    b.matched_surface,
    nt.n_tokens,
    v.yt_video_id,
    v.title as video_title,
    v.transcript_source,
    c.id as channel_id,
    c.title as channel_title,
    (case
       when v.trust_tier_override is not null then v.trust_tier_override
       when c.trust_tier >= 3 then 3
       when v.transcript_source = 'manual_captions' then 1
       when v.transcript_source in ('asr_groq_whisper', 'asr_sensevoice') then 2
       when v.transcript_source = 'auto_captions' then 3
       else 2
     end)::smallint as effective_tier
  from best b
  join hearsay.segments s on s.id = b.segment_id
  join hearsay.videos v on v.id = s.video_id
  join hearsay.channels c on c.id = v.channel_id
  join lateral (
    select count(*)::int as n_tokens from hearsay.segment_tokens t where t.segment_id = s.id
  ) nt on true
  where v.status = 'indexed'
  order by
    b.match_rank,
    effective_tier,
    (
      (case when (s.end_ms - s.start_ms) between 2000 and 15000 then 1 else 0 end)
      + (case when b.matched_token_idx is not null
                   and b.matched_token_idx > 0
                   and b.matched_token_idx < nt.n_tokens - 1
              then 1 else 0 end)
    ) desc,
    s.id
  limit p_limit;
$$;

create or replace function hearsay.segment_neighbors(p_segment_ids bigint[])
returns table (
  segment_id bigint,
  prev_idx int,
  prev_text text,
  prev_start_ms int,
  next_idx int,
  next_text text,
  next_start_ms int
)
language sql
stable
as $$
  select
    s.id as segment_id,
    p.idx as prev_idx, p.text as prev_text, p.start_ms as prev_start_ms,
    n.idx as next_idx, n.text as next_text, n.start_ms as next_start_ms
  from hearsay.segments s
  left join hearsay.segments p on p.video_id = s.video_id and p.idx = s.idx - 1
  left join hearsay.segments n on n.video_id = s.video_id and n.idx = s.idx + 1
  where s.id = any (p_segment_ids);
$$;

create or replace function hearsay.corpus_stats()
returns table (language hearsay.lang, videos bigint, segments bigint)
language sql
stable
as $$
  select v.language,
         count(distinct v.id) as videos,
         count(s.id) as segments
  from hearsay.videos v
  left join hearsay.segments s on s.video_id = v.id
  where v.status = 'indexed'
  group by v.language;
$$;

grant execute on function hearsay.corpus_search(hearsay.lang, text, text, int) to authenticated;
grant execute on function hearsay.segment_neighbors(bigint[]) to authenticated;
grant execute on function hearsay.corpus_stats() to authenticated;
