import { NextResponse, after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { searchCorpus } from "@/lib/search";
import { searchExternal } from "@/lib/sources";
import { LANGS, type CorpusResult, type Lang, type SearchResponse } from "@/lib/types";

type CorpusOutcome = {
  corpus: Partial<Record<Lang, CorpusResult[]>>;
  corpusHits: number;
  reading: string | null;
  corpusError: boolean;
  translatedTo?: { word: string; reading: string; hits: number }[];
};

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

  // Corpus and external run in parallel and both fail soft: a transient DB/PGroonga error on
  // the corpus side (HANDOFF section 16) degrades to "corpus unavailable" with any external
  // results still returned, rather than 500-ing the whole request.
  const [corpusResult, external] = await Promise.all([
    searchCorpus(supabase, query, lang).then(
      (r): CorpusOutcome => ({ ...r, corpusError: false }),
      (): CorpusOutcome => ({ corpus: {}, corpusHits: 0, reading: null, corpusError: true }),
    ),
    searchExternal(supabase, query, targets).catch(() => []),
  ]);

  // Log the query + corpus hit count after the response is sent (best effort). `after` keeps
  // the write from being dropped when the serverless function returns (unlike a bare promise).
  after(async () => {
    try {
      await supabase
        .from("search_log")
        .insert({ query, language: lang, corpus_hits: corpusResult.corpusHits });
    } catch {
      // logging is best-effort; never surface it
    }
  });

  const body: SearchResponse = {
    query,
    lang,
    corpus: corpusResult.corpus,
    corpusHits: corpusResult.corpusHits,
    external,
    // Don't invite deepening when we don't actually know the corpus is thin.
    suggestDeepening:
      !corpusResult.corpusError && corpusResult.corpusHits < SUGGEST_DEEPENING_BELOW,
    reading: corpusResult.reading,
    corpusError: corpusResult.corpusError,
    translatedTo: corpusResult.translatedTo,
  };
  return NextResponse.json(body);
}
