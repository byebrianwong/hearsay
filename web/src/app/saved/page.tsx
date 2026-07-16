import { Nav } from "@/components/Nav";
import { SavedWordRow } from "@/components/SavedWordRow";
import { createClient } from "@/lib/supabase/server";
import type { SavedWord } from "@/lib/types";

export const dynamic = "force-dynamic";

async function loadSaved(): Promise<SavedWord[]> {
  try {
    const supabase = await createClient();
    const { data } = await supabase
      .from("saved_words")
      .select("*")
      .order("created_at", { ascending: false });
    return (data as SavedWord[] | null) ?? [];
  } catch {
    return [];
  }
}

export default async function SavedPage() {
  const words = await loadSaved();
  return (
    <>
      <Nav />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-6">
        <h1 className="text-xl font-semibold tracking-tight">Saved words</h1>
        {words.length === 0 ? (
          <p className="text-muted">
            No saved words yet. Use “Save word” on a search result.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {words.map((w) => (
              <SavedWordRow key={w.id} word={w} />
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
