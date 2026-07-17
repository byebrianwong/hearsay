-- hearsay :: 0002_rls
-- Row Level Security. See docs/HANDOFF.md sections 6 and 13.
--
-- IMPORTANT in a shared project: the `authenticated` role includes logged-in users of every
-- app in this Supabase project. RLS below restricts every hearsay data row to the single
-- owner (email = hearsay.config.allowed_email), so other apps' users see nothing. The worker
-- uses the service_role key and bypasses RLS. hearsay.config is readable only through the
-- security-definer allowed_email() function — it is never granted to anon/authenticated, so
-- the owner's email is not exposed to other apps' users.
--
-- After applying, set the allowed email (see supabase/seed.sql), matching web ALLOWED_EMAIL:
--   insert into hearsay.config (key, value) values ('allowed_email', 'you@example.com')
--   on conflict (key) do update set value = excluded.value;

create table if not exists hearsay.config (
  key text primary key,
  value text not null
);
grant all on hearsay.config to service_role;  -- authenticated intentionally NOT granted

-- Reads the configured allowed email. security definer so it works without granting
-- authenticated any access to hearsay.config. Revoked from PUBLIC so other apps' users
-- cannot call it to read the owner's email.
create or replace function hearsay.allowed_email()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select value from hearsay.config where key = 'allowed_email';
$$;
revoke all on function hearsay.allowed_email() from public;

-- True only for the single owner. security definer so it may call allowed_email() while that
-- function stays private. auth.jwt() still reflects the calling request's claims.
create or replace function hearsay.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'email', '') = hearsay.allowed_email()
     and hearsay.allowed_email() is not null;
$$;
grant execute on function hearsay.is_owner() to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'channels', 'videos', 'segments', 'segment_tokens',
    'saved_words', 'search_log', 'jobs', 'external_cache'
  ]
  loop
    execute format('alter table hearsay.%I enable row level security;', t);
    execute format('drop policy if exists owner_all on hearsay.%I;', t);
    execute format(
      'create policy owner_all on hearsay.%I for all to authenticated using (hearsay.is_owner()) with check (hearsay.is_owner());',
      t
    );
  end loop;
end $$;
