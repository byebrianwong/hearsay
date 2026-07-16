-- hearsay :: 0002_rls
-- Row Level Security. See docs/HANDOFF.md sections 6 and 13.
--
-- Model: single-user personal tool. The one allowed user (matched by email) gets full
-- access via the authenticated role; the worker uses the service_role key and bypasses
-- RLS entirely. The allowed email is stored in app.config so RLS can mirror the same
-- check the Next.js middleware performs against the ALLOWED_EMAIL env var.
--
-- IMPORTANT: after applying migrations, set the allowed email (see supabase/seed.sql):
--   insert into app.config (key, value) values ('allowed_email', 'you@example.com')
--   on conflict (key) do update set value = excluded.value;
-- Until it is set, app.allowed_email() returns null and no authenticated row is visible
-- (secure by default -- the owner is locked out rather than the table being world-open).

create schema if not exists app;

create table if not exists app.config (
  key text primary key,
  value text not null
);

-- Reads the configured allowed email. security definer so the authenticated role can call
-- it without needing direct select on app.config.
create or replace function app.allowed_email()
returns text
language sql
stable
security definer
set search_path = app
as $$
  select value from app.config where key = 'allowed_email';
$$;

create or replace function app.is_owner()
returns boolean
language sql
stable
as $$
  select coalesce(auth.jwt() ->> 'email', '') = app.allowed_email()
     and app.allowed_email() is not null;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'channels', 'videos', 'segments', 'segment_tokens',
    'saved_words', 'search_log', 'jobs', 'external_cache'
  ]
  loop
    execute format('alter table %I enable row level security;', t);
    execute format('drop policy if exists owner_all on %I;', t);
    execute format(
      'create policy owner_all on %I for all to authenticated using (app.is_owner()) with check (app.is_owner());',
      t
    );
  end loop;
end $$;
