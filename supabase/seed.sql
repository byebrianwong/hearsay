-- hearsay :: seed
-- Applied by `supabase db reset`. The single required seed is the allowed email, which must
-- equal the web app's ALLOWED_EMAIL env var (RLS mirrors that check -- see 0002_rls.sql).
--
-- Edit the value below before running `supabase db reset`, or set it any time with:
--   insert into hearsay.config (key, value) values ('allowed_email', 'you@example.com')
--   on conflict (key) do update set value = excluded.value;

insert into hearsay.config (key, value)
values ('allowed_email', 'CHANGE_ME@example.com')
on conflict (key) do update set value = excluded.value;
