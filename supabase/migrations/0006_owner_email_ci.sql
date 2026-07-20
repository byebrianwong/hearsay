-- hearsay :: 0006_owner_email_ci
-- Make the RLS owner check case-insensitive so it mirrors the web edge gate.
--
-- HANDOFF section 13 requires the middleware and RLS to enforce the SAME check. The
-- middleware lowercases both the session email and ALLOWED_EMAIL
-- (web/src/lib/supabase/middleware.ts), but hearsay.is_owner() (0002_rls.sql) compared with a
-- plain `=`. GoTrue stores emails lowercased, yet hearsay.config.allowed_email may be seeded
-- with uppercase (seed.sql only says "match ALLOWED_EMAIL"). In that case the owner would pass
-- the edge gate but fail every RLS check, silently seeing empty pages and rejected writes.
-- Lowercasing both sides here closes that gap. `create or replace` keeps the existing grant.

create or replace function hearsay.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select hearsay.allowed_email() is not null
     and lower(coalesce(auth.jwt() ->> 'email', '')) = lower(hearsay.allowed_email());
$$;
