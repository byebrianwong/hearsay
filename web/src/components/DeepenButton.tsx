"use client";

import { useState } from "react";
import { enqueueDeepen } from "@/app/actions";
import { LANG_LABEL, type Lang } from "@/lib/types";

/**
 * "Find more clips" — queues a deepen_word job. Shown when corpus hits are thin
 * (section 10). For lang=all we queue one job per language.
 */
export function DeepenButton({ word, langs }: { word: string; langs: Lang[] }) {
  const [state, setState] = useState<"idle" | "queuing" | "done" | "error">("idle");

  async function onClick() {
    setState("queuing");
    const results = await Promise.all(langs.map((l) => enqueueDeepen(word, l)));
    setState(results.every((r) => r.ok) ? "done" : "error");
  }

  if (state === "done") {
    return (
      <p className="text-sm text-muted">
        Queued a deepening job for {langs.map((l) => LANG_LABEL[l]).join(", ")}. New clips will
        appear in the corpus once the worker finishes — check{" "}
        <a href="/jobs" className="text-accent hover:underline">
          Jobs
        </a>
        .
      </p>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={onClick}
        disabled={state === "queuing"}
        className="rounded-md border border-border px-4 py-2 text-sm font-medium hover:border-accent disabled:opacity-60"
      >
        {state === "queuing" ? "Queuing…" : "Find more clips"}
      </button>
      {state === "error" && <span className="text-sm text-red-500">Failed to queue.</span>}
    </div>
  );
}
