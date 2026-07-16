import { Nav } from "@/components/Nav";
import { SearchBox } from "@/components/SearchBox";
import { ResultCard } from "@/components/ResultCard";
import { ExternalCard } from "@/components/ExternalCard";
import { DeepenButton } from "@/components/DeepenButton";
import { createClient } from "@/lib/supabase/server";
import { searchCorpus } from "@/lib/search";
import { searchExternal } from "@/lib/sources";
import { LANGS, LANG_LABEL, type Lang } from "@/lib/types";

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
  const [{ corpus, corpusHits, reading }, external] = await Promise.all([
    searchCorpus(supabase, query, lang),
    query ? searchExternal(supabase, query, targets).catch(() => []) : Promise.resolve([]),
  ]);

  if (query) {
    supabase
      .from("search_log")
      .insert({ query, language: lang, corpus_hits: corpusHits })
      .then(
        () => {},
        () => {},
      );
  }

  const suggestDeepening = query.length > 0 && corpusHits < 3;
  const groupedLangs = (lang === "all" ? LANGS : [lang]).filter((l) => (corpus[l]?.length ?? 0) > 0);

  return (
    <>
      <Nav />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6">
        <SearchBox initialQuery={query} initialLang={lang} />

        {query && (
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
                <ResultCard key={r.segmentId} result={r} queryWord={query} />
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

        {query && corpusHits === 0 && external.length === 0 && !suggestDeepening && (
          <p className="text-muted">No results.</p>
        )}
      </main>
    </>
  );
}
