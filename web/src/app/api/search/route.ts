import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { searchCorpus } from "@/lib/search";
import { searchExternal } from "@/lib/sources";
import { LANGS, type Lang, type SearchResponse } from "@/lib/types";

const SUGGEST_DEEPENING_BELOW = 3; // section 8.8

function parseLang(raw: string | null): Lang | "all" | null {
  if (raw === "all") return "all";
  if (raw && (LANGS as string[]).includes(raw)) return raw as Lang;
  return null;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("q") ?? "").trim();
  const lang = parseLang(searchParams.get("lang"));

  if (!query) {
    return NextResponse.json({ error: "missing query (q)" }, { status: 400 });
  }
  if (!lang) {
    return NextResponse.json(
      { error: "invalid lang; expected ja|yue|cmn|all" },
      { status: 400 },
    );
  }

  const supabase = await createClient();
  const targets: Lang[] = lang === "all" ? [...LANGS] : [lang];

  // Corpus and external sources run in parallel; a failing external side never blocks corpus.
  const [corpusResult, external] = await Promise.all([
    searchCorpus(supabase, query, lang),
    searchExternal(supabase, query, targets).catch(() => []),
  ]);

  // Log the query + corpus hit count (best effort; never fail the request over logging).
  supabase
    .from("search_log")
    .insert({ query, language: lang, corpus_hits: corpusResult.corpusHits })
    .then(
      () => {},
      () => {},
    );

  const body: SearchResponse = {
    query,
    lang,
    corpus: corpusResult.corpus,
    corpusHits: corpusResult.corpusHits,
    external,
    suggestDeepening: corpusResult.corpusHits < SUGGEST_DEEPENING_BELOW,
    reading: corpusResult.reading,
  };
  return NextResponse.json(body);
}
