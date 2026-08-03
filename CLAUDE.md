# CLAUDE.md — hearsay

Search timestamped clips of native speakers (ja / yue / cmn) actually saying a word.
Full spec: [docs/HANDOFF.md](docs/HANDOFF.md). Read it before changing behavior.

## The two-environment split (hard constraint)

There are two runtime environments and they must never be mixed up:

1. **Web app** (`web/`, Next.js on Vercel) — **read path only**. It never contacts YouTube
   for transcripts or audio. It reads Supabase, embeds YouTube players, and (phase 2) calls
   external text APIs server-side.
2. **Ingestion worker** (`worker/`, Python on the owner's Mac) — **all** YouTube transcript
   fetching, audio downloading, and ASR happens here. YouTube blocks datacenter IPs
   (Vercel/AWS/GCP) for transcript/media, so this split is a constraint, not a preference.

**Never fetch YouTube transcripts or audio from serverless / the web app.** If a task seems
to need it there, it belongs in the worker.

## Media policy (hard constraint)

Playback is always via YouTube embeds or timestamped links. Never store, rehost, or serve
downloaded audio/video. ASR temp audio is deleted immediately after transcription (a
`finally` block). No public signup, no multi-tenancy.

## Access model

Two modes, via `HEARSAY_AUTH_DISABLED` (`web/src/lib/auth-mode.ts`):
- **Default (deploy): public read + admin write.** Anyone can search/read the corpus (served
  server-side via the secret key). Only a signed-in `ALLOWED_EMAIL` admin can write — saving
  words, and anything that spends YouTube quota (deepen / index). Writes are enforced by
  `requireAdmin()` in `web/src/app/actions.ts` (not just hidden UI); admin pages
  (`/channels`, `/jobs`, `/saved`) are gated in middleware.
- **`HEARSAY_AUTH_DISABLED=true` (local): no auth**, every visitor is admin. Local only.

Auth state is per-request — pages that branch on `isAdmin()` must not be statically cached
(the home page sets `export const dynamic = "force-dynamic"`).

## Commands

Web (`cd web`):
- `pnpm dev` — dev server
- `pnpm build` — production build (must pass before deploy)
- `pnpm lint` — eslint
- `pnpm typecheck` — `tsc --noEmit`

Worker (`cd worker`, uv on PATH — see README if `uv` is not found):
- `uv sync` — install/lock deps
- `uv run pytest` — tests
- `uv run hearsay ingest-channel <url|id> [--limit N]`
- `uv run hearsay ingest-video <url|id>`
- `uv run hearsay worker` — poll the jobs table, one job at a time
- `uv run hearsay retokenize` — rebuild segment_tokens after tokenizer changes

Migrations (`supabase/migrations/`, applied with the Supabase CLI):
- `supabase db reset` — apply all migrations + `seed.sql` to the local DB
- `supabase db push` — apply to the linked project
- Add a new migration as the next `NNNN_name.sql`; never edit an applied migration in place.
- After applying, set the allowed email (see `supabase/seed.sql`) to match `ALLOWED_EMAIL`.

## Data model is the contract

`supabase/migrations/` defines the interface between worker (writes via service role,
bypasses RLS) and web (reads via the owner session, RLS-enforced). Both sides depend on
`segments.text_norm` being normalized identically (NFKC everywhere; OpenCC `t2s` for
`cmn`/`yue`; never t2s on `ja`). If you change normalization or tokenization, update both
sides and run `retokenize`.

All objects live in a dedicated **`hearsay` schema** (not `public`) so the app can share a
Supabase project with others. Both clients set their default schema to `hearsay`
(`web/src/lib/supabase/schema.ts`, `worker/.../db.py`), and the hosted project must expose
`hearsay` in its API settings. Keep new tables/functions in this schema.

## Phases (acceptance criteria gate transitions — HANDOFF section 14)

0. Scaffolding — login works, empty search renders, DB reachable.
1. Corpus core (ja + cmn captions) — ingest a channel, ranked corpus search, cued embeds.
1.5. Cantonese ASR path — yue transcribes audio by default, quality gate, jyutping.
2. Federation — external adapters, cached, source-labeled, fail-soft.
3. Deepening + polish — deepen jobs, saved words, jobs page.

Do not start a phase before the previous phase's acceptance criteria pass. Golden test set
is HANDOFF section 17.

## Conventions

- Highest-regression areas are tokenization and segment merging — unit tests with fixture
  transcripts per language come before code that builds on them.
- Never guess real channels for `worker/seeds/channels.yaml`; the owner fills those in.
- Env vars (new Supabase key format): web needs `NEXT_PUBLIC_SUPABASE_URL`,
  `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_…`), `SUPABASE_SECRET_KEY`
  (`sb_secret_…`), `ALLOWED_EMAIL` (+ optional `NADESHIKO_API_KEY`, `RAPIDAPI_KEY`). Worker
  needs `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `YOUTUBE_API_KEY`, optional `GROQ_API_KEY`,
  `ASR_ENGINE=groq|sensevoice`.
