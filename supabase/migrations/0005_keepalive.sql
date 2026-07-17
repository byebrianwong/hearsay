-- hearsay :: 0005_keepalive
-- A trivial, unprivileged RPC the keep-alive GitHub Action calls every ~3 days so the free
-- Supabase project does not pause after ~7 days idle (section 13). Returns 1; touches nothing.
-- The workflow POSTs /rest/v1/rpc/ping with header `Content-Profile: hearsay`.

create or replace function hearsay.ping()
returns int
language sql
stable
as $$
  select 1;
$$;

grant execute on function hearsay.ping() to anon, authenticated;
