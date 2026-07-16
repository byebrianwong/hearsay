-- hearsay :: 0004_admin
-- Per-channel stats for the /channels page (section 12).

create or replace function channel_stats()
returns table (
  channel_id uuid,
  videos bigint,
  indexed bigint,
  failed bigint,
  segments bigint
)
language sql
stable
as $$
  select
    c.id as channel_id,
    count(distinct v.id) as videos,
    count(distinct v.id) filter (where v.status = 'indexed') as indexed,
    count(distinct v.id) filter (where v.status = 'failed') as failed,
    count(s.id) as segments
  from channels c
  left join videos v on v.channel_id = c.id
  left join segments s on s.video_id = v.id
  group by c.id;
$$;

grant execute on function channel_stats() to authenticated;
