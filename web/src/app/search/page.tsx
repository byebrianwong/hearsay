import { after } from "next/server";
import { Nav } from "@/components/Nav";
import { SearchBox } from "@/components/SearchBox";
import { ResultCard } from "@/components/ResultCard";
import { ExternalCard } from "@/components/ExternalCard";
import { DeepenButton } from "@/components/DeepenButton";
import { createClient, isAdmin } from "@/lib/supabase/server";
import { searchCorpus } from "@/lib/search";
import { searchExternal } from "@/lib/sources";
import Link from "next/link";
import { LANGS, LANG_LABEL, type CorpusResult, type Lang } from "@/lib/types";

function parseLang(raw: string | undefined): Lang | "all" | null {
  if (raw === "all") return "all";
  if (raw && (LANGS as string[]).includes(raw)) return raw as Lang;
  return null;
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; lang?: string }>;
}) {
  const params = await searchParams;
  const query = (params.q ?? "").trim();
  const lang = parseLang(params.lang) ?? "all";

  const supabase = await createClient();
  const targets: Lang[] = lang === "all" ? [...LANGS] : [lang];

  // searchCorpus / searchExternal short-circuit to empty for a blank query (no DB call).
  // Both fail soft: a corpus DB/PGroonga error (HANDOFF section 16) degrades to a notice with
  // external results still shown, rather than rendering Next's default crash page.
  const [corpusRes, external] = await Promise.all([
    searchCorpus(supabase, query, lang).then(
      (r) => ({ ...r, corpusError: false }),
      () => ({
        corpus: {} as Partial<Record<Lang, CorpusResult[]>>,
        corpusHits: 0,
        reading: null as string | null,
        corpusError: true,
        translatedTo: undefined as { word: string; reading: string; hits: number }[] | undefined,
      }),
    ),
    query ? searchExternal(supabase, query, targets).catch(() => []) : Promise.resolve([]),
  ]);
  const { corpus, corpusHits, reading, corpusError, translatedTo } = corpusRes;

  if (query) {
    // Defer the log past render so it isn't dropped when the function returns (best effort).
    after(async () => {
      try {
        await supabase
          .from("search_log")
          .insert({ query, language: lang, corpus_hits: corpusHits });
      } catch {
        // logging is best-effort
      }
    });
  }

  // Deepening spends YouTube quota, so it's admin-only. Public visitors get read-only results.
  const admin = await isAdmin();
  const suggestDeepening = admin && query.length > 0 && !corpusError && corpusHits < 3;
  const groupedLangs = (lang === "all" ? LANGS : [lang]).filter((l) => (corpus[l]?.length ?? 0) > 0);

  return (
    <>
      <Nav />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6">
        <SearchBox initialQuery={query} initialLang={lang} />

        {query && corpusError && (
          <p className="rounded-lg border border-dashed border-border p-3 text-sm text-muted">
            Corpus search is temporarily unavailable. Showing external sources only.
          </p>
        )}

        {/* English -> Japanese: show the words we searched for. */}
        {translatedTo && translatedTo.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted">“{query}” →</span>
            {translatedTo.map((t) => (
              <Link
                key={t.word}
                href={`/search?q=${encodeURIComponent(t.reading)}&lang=ja`}
                className="cjk rounded-full border border-border px-3 py-1 hover:border-accent"
              >
                {t.word}
                {t.word !== t.reading && <span className="text-muted"> · {t.reading}</span>}
                {t.hits > 0 && <span className="text-muted"> ({t.hits})</span>}
              </Link>
            ))}
          </div>
        )}

        {query && !corpusError && (
          <p className="text-sm text-muted">
            {corpusHits > 0
              ? `${corpusHits} corpus result${corpusHits === 1 ? "" : "s"}`
              : "No corpus results"}
            {reading ? ` · reading: ${reading}` : ""}
          </p>
        )}

        {/* Corpus results, grouped by language (single group unless lang=all). */}
        {groupedLangs.map((l) => {
          const items = corpus[l] ?? [];
          if (items.length === 0) return null;
          return (
            <section key={l} className="flex flex-col gap-3">
              <h2 className="text-sm font-semibold tracking-tight">
                Your corpus
                {lang === "all" && <span className="text-muted"> · {LANG_LABEL[l]}</span>}
              </h2>
              {items.map((r) => (
                <ResultCard key={r.segmentId} result={r} queryWord={query} canSave={admin} />
              ))}
            </section>
          );
        })}

        {/* Deepening prompt when results are thin. */}
        {suggestDeepening && (
          <section className="flex flex-col gap-2 rounded-lg border border-dashed border-border p-4">
            <p className="text-sm">
              {corpusHits === 0
                ? "Nothing in your corpus yet for this word."
                : "Only a few results — want more?"}
            </p>
            <DeepenButton word={query} langs={targets} />
          </section>
        )}

        {/* External sources — always in their own section below corpus (section 7). */}
        {external.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="text-sm font-semibold tracking-tight">External sources</h2>
            {external.map((r, i) => (
              <ExternalCard key={`${r.source}-${i}`} result={r} />
            ))}
          </section>
        )}

        {query && !corpusError && corpusHits === 0 && external.length === 0 && !suggestDeepening && (
          <p className="text-muted">No results.</p>
        )}
      </main>
    </>
  );
}
