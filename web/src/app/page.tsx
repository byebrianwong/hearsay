import Link from "next/link";
import { Nav } from "@/components/Nav";
import { SearchBox } from "@/components/SearchBox";
import { createClient } from "@/lib/supabase/server";
import { LANG_LABEL, type Lang } from "@/lib/types";

type Stat = { language: Lang; videos: number; segments: number };
type Recent = { query: string; language: string };

async function loadStats(): Promise<Stat[]> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.rpc("corpus_stats");
    return (data as Stat[] | null) ?? [];
  } catch {
    return [];
  }
}

async function loadRecent(): Promise<Recent[]> {
  try {
    const supabase = await createClient();
    const { data } = await supabase
      .from("search_log")
      .select("query, language")
      .order("created_at", { ascending: false })
      .limit(24);
    // Dedupe by query+language, preserving recency order.
    const seen = new Set<string>();
    const out: Recent[] = [];
    for (const r of (data as Recent[] | null) ?? []) {
      const key = `${r.query}::${r.language}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(r);
    }
    return out.slice(0, 6);
  } catch {
    return [];
  }
}

export default async function HomePage() {
  const [stats, recent] = await Promise.all([loadStats(), loadRecent()]);
  const totalSegments = stats.reduce((n, s) => n + Number(s.segments), 0);

  return (
    <>
      <Nav />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-8 px-4 py-16">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Hear it said.</h1>
          <p className="mt-2 text-muted">
            Timestamped clips of native speakers actually using a word — Japanese,
            Cantonese, Mandarin.
          </p>
        </div>

        <SearchBox autoFocus />

        {recent.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted">Recent:</span>
            {recent.map((r) => (
              <Link
                key={`${r.query}-${r.language}`}
                href={`/search?q=${encodeURIComponent(r.query)}&lang=${r.language}`}
                className="cjk rounded-full border border-border px-3 py-1 hover:border-accent"
              >
                {r.query}
              </Link>
            ))}
          </div>
        )}

        <div className="text-sm text-muted">
          {totalSegments > 0 ? (
            <span>
              Corpus:{" "}
              {stats
                .map(
                  (s) =>
                    `${LANG_LABEL[s.language]} ${Number(s.segments).toLocaleString()} segments / ${Number(
                      s.videos,
                    ).toLocaleString()} videos`,
                )
                .join(" · ")}
            </span>
          ) : (
            <span>
              Corpus is empty. Add channels on the{" "}
              <Link href="/channels" className="underline">
                Channels
              </Link>{" "}
              page and index them with the worker.
            </span>
          )}
        </div>
      </main>
    </>
  );
}
