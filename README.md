# hearsay

Type a word in Japanese, Cantonese, or Mandarin; get a ranked list of timestamped clips of
native speakers actually saying it, each an embedded YouTube player cued to the moment the
word is spoken. A single-user personal language-learning tool.

Full design spec: [docs/HANDOFF.md](docs/HANDOFF.md).

## Layout

```
web/                Next.js (App Router), TypeScript, Tailwind — the read path (Vercel)
worker/             Python 3.12 (uv) — YouTube ingestion + ASR (runs on the owner's Mac)
supabase/migrations Postgres schema (PGroonga full-text, RLS), the worker/web contract
docs/HANDOFF.md     the build spec
```

Two environments, never mixed: the **web app never contacts YouTube** (datacenter IPs are
blocked); **all** transcript/audio fetching and ASR happens in the **worker** on a home IP.
Playback is always YouTube embeds/links — no media is ever stored or rehosted.

## Prerequisites

- Node 20+ and pnpm (`corepack enable`)
- Python 3.12 via [uv](https://docs.astral.sh/uv/). If `uv` is not on your PATH after
  `pip install --user uv`, add it: `export PATH="$HOME/Library/Python/3.9/bin:$PATH"`
  (or `python3 -m uv ...`).
- [Supabase CLI](https://supabase.com/docs/guides/cli) for migrations
- A Supabase project (free tier)

## Setup

**New here? Follow the ordered [go-live runbook](docs/SETUP.md)** — it walks clone → Supabase
→ Vercel → worker → golden-set acceptance in sequence. The condensed version:

### 1. Database

```bash
supabase link --project-ref <your-project-ref>   # or `supabase start` for local
supabase db push                                  # apply migrations/
# set the allowed email (must equal web ALLOWED_EMAIL); RLS mirrors this check:
psql "$DATABASE_URL" -c "insert into hearsay.config(key,value) values ('allowed_email','you@example.com') on conflict (key) do update set value=excluded.value;"
```

Everything is in a dedicated **`hearsay` schema** (safe to share a Supabase project with
other apps). Add `hearsay` to the project's Exposed schemas (Dashboard → Project Settings →
API), and ensure `pgroonga` is enabled — it is a Supabase extension; `0001_init.sql` runs
`create extension if not exists pgroonga`.

### 2. Web app

```bash
cd web
cp .env.example .env.local     # fill in the values below
pnpm install
pnpm dev                       # http://localhost:3000
```

`.env.local`:

| var | purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | publishable key `sb_publishable_…` (browser + server read via session) |
| `SUPABASE_SECRET_KEY` | secret key `sb_secret_…`; server-only; enqueues jobs, bypasses RLS |
| `ALLOWED_EMAIL` | the only email allowed to sign in |
| `NADESHIKO_API_KEY` | optional (phase 2 external source) |
| `RAPIDAPI_KEY` | optional (Filmot, phase 2) |

Sign in with an email OTP; any other email is rejected by middleware and RLS.

### 3. Worker (on the Mac)

```bash
cd worker
cp .env.example .env           # SUPABASE_URL, SUPABASE_SECRET_KEY, YOUTUBE_API_KEY, ...
uv sync
uv run pytest                  # unit tests (tokenization, segment merging, normalization)
uv run hearsay ingest-channel <channel_url_or_id> --limit 20
uv run hearsay worker          # long-running: polls the jobs table
```

Fill in real channels in `worker/seeds/channels.yaml` (ships with placeholders only).

## Keeping Supabase awake

The free tier pauses after ~7 days idle. `.github/workflows/keepalive.yml` runs a trivial
select every 3 days; add `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` as repo secrets.

## Development

See [CLAUDE.md](CLAUDE.md) for the environment split, commands, and the phase order.
Build order and acceptance criteria are in [docs/HANDOFF.md](docs/HANDOFF.md) section 14.
