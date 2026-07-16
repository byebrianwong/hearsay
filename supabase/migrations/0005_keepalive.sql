-- hearsay :: 0005_keepalive
-- A trivial, unprivileged RPC the keep-alive GitHub Action calls every ~3 days so the free
-- Supabase project does not pause after ~7 days idle (section 13). Returns 1; touches nothing.

create or replace function ping()
returns int
language sql
stable
as $$
  select 1;
$$;

grant execute on function ping() to anon;
grant execute on function ping() to authenticated;
