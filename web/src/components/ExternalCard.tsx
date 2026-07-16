"use client";

import { YouTubeEmbed } from "./YouTubeEmbed";
import type { UsageResult } from "@/lib/types";

const SOURCE_LABEL: Record<UsageResult["source"], string> = {
  corpus: "Corpus",
  immersionkit: "Immersion Kit",
  nadeshiko: "Nadeshiko",
  filmot: "Filmot",
  tatoeba: "Tatoeba",
};

/** Renders one external (federated) usage result. Always labeled with its source badge. */
export function ExternalCard({ result }: { result: UsageResult }) {
  return (
    <article className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
      {result.media.kind === "youtube" && (
        <div className="sm:max-w-sm">
          <YouTubeEmbed
            videoId={result.media.videoId}
            startS={Math.max(0, Math.floor(result.media.startS) - 1)}
            endS={result.media.endS ? Math.ceil(result.media.endS) + 1 : Math.floor(result.media.startS) + 8}
          />
        </div>
      )}

      <p className="cjk text-lg leading-relaxed">{result.text}</p>
      {result.reading && <p className="font-mono text-sm text-muted">{result.reading}</p>}
      {result.translation && <p className="text-sm text-muted">{result.translation}</p>}
      {result.note && <p className="text-xs text-muted">{result.note}</p>}

      {result.media.kind === "audio_url" && (
        <audio controls src={result.media.url} className="w-full" />
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full border border-border px-2 py-0.5 text-muted">
          {SOURCE_LABEL[result.source]}
        </span>
        <span className="rounded-full border border-border px-2 py-0.5 text-muted">External</span>
        <a
          href={result.attributionUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent hover:underline"
        >
          Source ↗
        </a>
      </div>
    </article>
  );
}
