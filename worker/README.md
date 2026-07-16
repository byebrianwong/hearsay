# hearsay worker

Python ingestion worker for **hearsay**. Fetches YouTube captions (or runs ASR),
segments and tokenizes transcripts for Japanese (`ja`), Cantonese (`yue`) and
Mandarin (`cmn`), and indexes the result into Supabase. All YouTube transcript
fetching, audio download, and ASR happens **here on the Mac** — never from the web
app / serverless (YouTube blocks datacenter IPs). See `../docs/HANDOFF.md`.

## The normalization contract (do not break)

Search compares a query, normalized on the web side, against what this worker
stores. `src/hearsay_worker/normalize.py` **must** stay byte-for-byte compatible
with `web/src/lib/normalize.ts`:

- `text_norm` (`segments.text_norm`): Unicode **NFKC**, collapse whitespace runs to
  a single space and trim; **additionally OpenCC `t2s`** (Traditional→Simplified)
  for `cmn`/`yue`; **never** t2s for `ja`.
- Reading canonical form (`segment_tokens.reading` / `lemma_reading`): **lowercase,
  tone numbers kept, all whitespace removed**. `ja` readings are **hiragana** (unidic
  katakana readings are converted, code points `0x30A1..0x30F6` only, matching the web's
  `toHiragana`). Examples: jyutping 唔該 → `m4goi1`; pinyin 没关系 → `mei2guan1xi5`;
  ja 食べる → `たべる`.

If you change normalization or tokenization here, update `web/src/lib/normalize.ts`
too and run `uv run hearsay retokenize`.

## Setup (uv)

`uv` manages Python 3.12. If `uv` is not on your PATH, invoke it by full path
(as this machine is set up):

```bash
~/Library/Python/3.9/bin/uv sync          # create .venv, install deps, write uv.lock
~/Library/Python/3.9/bin/uv run pytest     # run the offline unit tests
```

Once `uv` is on PATH the commands are just `uv sync` / `uv run pytest`.

### Optional heavy ASR extra (SenseVoice)

The default install is light. The local ASR engine (funasr + torch) is behind an
extra so `uv sync` stays fast:

```bash
uv sync --extra sensevoice   # only if you want ASR_ENGINE=sensevoice (local, preferred for yue)
```

Groq ASR (the default engine) needs no extra — it is a plain HTTPS call.

## Configuration

Copy `.env.example` to `.env` and fill it in:

```
SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...
YOUTUBE_API_KEY=...
GROQ_API_KEY=...            # optional; required only when ASR_ENGINE=groq and ASR is needed
ASR_ENGINE=groq            # groq (default) | sensevoice
```

Required for anything that touches the DB: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.
Required for ingestion metadata: `YOUTUBE_API_KEY`. Modules import fine without any
env set (clients are created lazily), so the test suite runs with zero configuration.

## Commands

```bash
uv run hearsay ingest-channel <channel_url_or_id> [--limit N]
uv run hearsay ingest-video   <video_url_or_id>
uv run hearsay worker            # poll the jobs table every 30s, one job at a time
uv run hearsay retokenize        # rebuild segment_tokens after tokenizer changes
uv run hearsay load-seeds        # upsert worker/seeds/channels.yaml into the channels table
```

`ingest-channel` / `ingest-video` / `deepen` can also be driven by enqueuing rows in
the `jobs` table (`index_channel` / `index_video` / `deepen_word`); the `worker`
command drains that queue.

## Seeds

`seeds/channels.yaml` holds curated channels (`yt_channel_id`, `language`,
`trust_tier`, `title`, `notes`). The shipped entries are **obvious placeholders** —
replace them with real channels before indexing, then `uv run hearsay load-seeds`.

## Tests

`uv run pytest` runs fully offline (no network, no DB, no ASR). Coverage:

- `test_normalize.py` — NFKC, t2s (沒關係→没关系), ja is never t2s, canonical reading form, katakana→hiragana.
- `test_tokenize_ja.py` — 食べた → lemma 食べる, lemma_reading たべる; おばあちゃん handled.
- `test_tokenize_cmn.py` — 没关系 → `mei2guan1xi5`; jieba segmentation sane.
- `test_tokenize_yue.py` — 唔該 → `m4goi1`; a `m4 goi1` query canonicalizes to a match.
- `test_segmenter.py` — 3–15s merge bounds, splits on 。？！, idx/start_ms/end_ms.
- `test_cantonese_gate.py` — the marker-char quality gate flags SWC/garbage, passes real Cantonese.

The Japanese tokenizer needs the `unidic-lite` dictionary, which ships bundled inside
the wheel (no network download), so `test_tokenize_ja.py` runs offline once `uv sync`
has installed dependencies.
