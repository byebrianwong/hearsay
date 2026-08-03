# hearsay — go-live runbook

Ordered steps to take the repo from clone to a working, indexed, searchable app. Do them in
order; each phase gates the next (HANDOFF §14). Commands assume repo root unless noted.

Prerequisites: Node 20+ with pnpm (`corepack enable`), the [Supabase CLI](https://supabase.com/docs/guides/cli),
and Python via [uv](https://docs.astral.sh/uv/). If `uv` isn't on PATH after
`pip install --user uv`, add `export PATH="$HOME/Library/Python/3.9/bin:$PATH"`.

---

## 1. Supabase (unblocks everything)

Create a project at [supabase.com](https://supabase.com) (free tier is fine) — **or reuse an
existing one**: everything lives in a dedicated `hearsay` schema, so it shares a project with
other apps without colliding (see the note below). Then:

```bash
supabase link --project-ref <your-project-ref>
supabase db push                 # applies supabase/migrations/*.sql
```

`0001_init.sql` runs `create extension if not exists pgroonga` — PGroonga is a Supabase
extension, so this works on the hosted project with no extra step.

**Expose the schema to the API.** So PostgREST (and thus the app) can reach the `hearsay`
schema, add it in **Dashboard → Project Settings → API → Exposed schemas** (add `hearsay`
alongside `public`). Local dev already has this via `supabase/config.toml`.

Set the single allowed email (RLS mirrors this; until it's set you are locked out by design):

```sql
-- run in the Supabase SQL editor, or via psql against the project:
insert into hearsay.config (key, value)
values ('allowed_email', 'byebrianwong@gmail.com')
on conflict (key) do update set value = excluded.value;
```

> **Sharing a Supabase project.** All hearsay objects (tables, types, functions) are in the
> `hearsay` schema — nothing is added to `public`. RLS restricts every row to the one owner
> email, and because `authenticated` in a shared project includes other apps' logged-in
> users, `hearsay.config` (which holds that email) is readable only through a security-definer
> function, never granted to `authenticated`. To remove hearsay entirely: `drop schema
> hearsay cascade;`.

**Gate (Phase 0):** `select 1` works — you can verify later via the app's `/api/health`.

---

## 2. Web app — local, then Vercel

### Local
```bash
cd web
cp .env.example .env.local        # fill in the values below
pnpm install
pnpm dev                          # http://localhost:3000
```

`.env.local` / Vercel env vars:

| var | where to find it |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Project Settings → API Keys → publishable (`sb_publishable_…`) |
| `SUPABASE_SECRET_KEY` | same page → secret key (`sb_secret_…`); server only |
| `ALLOWED_EMAIL` | must equal the `hearsay.config` value from step 1 |
| `NADESHIKO_API_KEY`, `RAPIDAPI_KEY` | optional (phase 2 external sources) |

Sign in with the email OTP; the code is emailed by Supabase Auth.

### Deploy to Vercel
The Next.js app lives in `web/`, so the Vercel project's **Root Directory must be `web`**.

- **Dashboard:** New Project → import `byebrianwong/hearsay` → set *Root Directory* = `web`
  (framework auto-detects as Next.js; `web/vercel.json` pins it) → add the env vars above →
  Deploy.
- **CLI** (already installed): `cd web && vercel link && vercel --prod`. Add env with
  `vercel env add <NAME>`.

**Access model on the deploy.** Leave `HEARSAY_AUTH_DISABLED` **unset** in Vercel: the site is
then **public read + admin write** — anyone can search and listen, but only a signed-in
`ALLOWED_EMAIL` admin can save words or spend YouTube quota (deepen / index). Do **not** set
`HEARSAY_AUTH_DISABLED=true` on a public deploy — that makes every visitor an admin. (Locally
it's fine and convenient: `web/.env.local` sets it `true` so you skip login.)

**Gate (Phase 0):** the search page renders for anyone; you can sign in and reach
`/channels`, `/jobs`, `/saved`.

---

## 3. Worker — on your Mac (never on Vercel)

All YouTube fetching happens here (datacenter IPs are blocked). Configure:

```bash
cd worker
cp .env.example .env               # SUPABASE_URL, SUPABASE_SECRET_KEY, YOUTUBE_API_KEY, ...
uv sync                            # add: --extra sensevoice  for local Cantonese ASR
uv run pytest                      # 54 tests, all offline — sanity check the install
```

Worker env: `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `YOUTUBE_API_KEY` (required);
`GROQ_API_KEY` + `ASR_ENGINE=groq|sensevoice` (needed for Cantonese and any ASR path).

### Add real channels (only you can — the repo ships placeholders)
Either edit `worker/seeds/channels.yaml` with real `UC…` ids then load them, or add them in
the web `/channels` UI. A channel row must exist before ingesting (so language + trust tier
are known — `ingest-channel` refuses unknown channels).

```bash
uv run hearsay load-seeds          # skips placeholders; real entries are upserted into channels
```

### Ingest
```bash
uv run hearsay ingest-channel <UC… or channel URL> --limit 20   # synchronous
# —or— queue it from the /channels UI ("Index now") and run the poller:
uv run hearsay worker              # processes the jobs queue, one at a time
```

Other commands: `ingest-video <id>`, `deepen <word> <lang>`, `retokenize` (after tokenizer
changes).

**Gate (Phase 1):** searching 食べる returns a segment containing 食べた; 没关系 matches a
Traditional-subtitled 沒關係; the player starts within ~1s of the term for ≥8/10 sampled hits.

---

## 4. Cantonese (Phase 1.5)

`yue` always transcribes audio — it never trusts captions (HANDOFF §9a). So it needs ASR:
- `ASR_ENGINE=groq` (default) with `GROQ_API_KEY`, or
- `uv sync --extra sensevoice` and `ASR_ENGINE=sensevoice` for local, zero-marginal-cost ASR
  (preferred for Cantonese quality).

**Gate (Phase 1.5):** searching 唔該 returns clips where the audio says 唔該; the
marker-character quality gate passes on a known conversational channel; `m4 goi1` (jyutping)
finds the same clips.

---

## 5. Keep it alive + optional sources

- **Keep-alive:** add repo secrets `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`; the
  `.github/workflows/keepalive.yml` action pings every 3 days so the free project doesn't
  pause.
- **External sources (Phase 2):** set `NADESHIKO_API_KEY` and/or `RAPIDAPI_KEY` (Filmot) in
  the web env. Immersion Kit and Tatoeba need no key. All fail soft if absent.

---

## 6. Golden-set acceptance (HANDOFF §17)

Once a channel per language is indexed, walk the golden set to formally close the phases:

| lang | query | expect |
|---|---|---|
| ja | 食べる | matches 食べた / 食べています (lemma) |
| ja | たべる | reading search returns the same as 食べる |
| cmn | 没关系 | matches segments displayed as 沒關係 (t2s) |
| yue | 唔該 | audio says 唔該; distinct from 多謝 |
| yue | m4 goi1 | jyutping reading returns the 唔該 clips |
| all | 先生 | Japanese and Chinese results grouped separately |

---

## Troubleshooting

- **Locked out of the app** → `hearsay.config` `allowed_email` doesn't match `ALLOWED_EMAIL`.
- **Empty API / `PGRST106` schema errors** → the `hearsay` schema isn't in the project's
  Exposed schemas (step 1).
- **YouTube RequestBlocked/IpBlocked** → home IP throttled; back off, or configure a
  residential proxy (HANDOFF §16). Never move fetching to the web app.
- **`uv: command not found`** → `export PATH="$HOME/Library/Python/3.9/bin:$PATH"`.
- **Empty search but data exists** → confirm the video `status = 'indexed'`; only indexed
  videos are searched.
