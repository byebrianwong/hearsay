"use client";

import { useState } from "react";
import { YouTubeEmbed } from "./YouTubeEmbed";
import { saveWord } from "@/app/actions";
import {
  embedWindow,
  hasKanji,
  msToClock,
  readingSpace,
  tierLabel,
  transcriptSourceLabel,
  youtubeTimestampUrl,
} from "@/lib/format";
import { LANG_LABEL, type CorpusResult, type Lang, type ResultToken } from "@/lib/types";

function Highlighted({ text, span }: { text: string; span: [number, number] | null }) {
  if (!span) return <>{text}</>;
  const [a, b] = span;
  return (
    <>
      {text.slice(0, a)}
      <mark className="hs-hit">{text.slice(a, b)}</mark>
      {text.slice(b)}
    </>
  );
}

function ReadingLine({ tokens, lang }: { tokens: ResultToken[]; lang: Lang }) {
  if (tokens.length === 0) return null;
  if (lang === "ja") {
    return (
      <p className="cjk mt-1 text-base leading-loose">
        {tokens.map((t, i) =>
          t.reading && hasKanji(t.surface) ? (
            <ruby key={i}>
              {t.surface}
              <rt>{t.reading}</rt>
            </ruby>
          ) : (
            <span key={i}>{t.surface}</span>
          ),
        )}
      </p>
    );
  }
  const line = tokens
    .map((t) => (t.reading ? readingSpace(t.reading, lang) : ""))
    .filter(Boolean)
    .join(" ");
  return <p className="mt-1 font-mono text-sm text-muted">{line}</p>;
}

function Badge({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted">
      {children}
    </span>
  );
}

export function ResultCard({
  result,
  queryWord,
  canSave = true,
}: {
  result: CorpusResult;
  queryWord: string;
  /** Only admins can save; public viewers see the card without a Save button. */
  canSave?: boolean;
}) {
  const [showReading, setShowReading] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const { startS, endS } = embedWindow(result.startMs, result.endMs);
  const srcLabel = transcriptSourceLabel(result.transcriptSource);

  async function onSave() {
    setSaving(true);
    const res = await saveWord(queryWord, result.language);
    setSaving(false);
    if (res.ok) setSaved(true);
  }

  return (
    <article className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3 sm:flex-row">
      <div className="sm:w-2/5 sm:shrink-0">
        <YouTubeEmbed
          videoId={result.ytVideoId}
          startS={startS}
          endS={endS}
          title={result.videoTitle ?? undefined}
        />
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="text-sm leading-relaxed text-muted">
          {result.prev && <p className="cjk truncate">{result.prev.text}</p>}
          <p className="cjk text-lg leading-relaxed text-foreground">
            <Highlighted text={result.text} span={result.highlight} />
          </p>
          {result.next && <p className="cjk truncate">{result.next.text}</p>}
        </div>

        {showReading && (
          <>
            <ReadingLine tokens={result.tokens} lang={result.language} />
            {result.romaji && (
              <p className="font-mono text-sm text-muted">{result.romaji}</p>
            )}
          </>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge>{LANG_LABEL[result.language]}</Badge>
          <Badge>{tierLabel(result.trustTier)}</Badge>
          {srcLabel && <Badge>{srcLabel}</Badge>}
          <span className="text-xs text-muted">· {msToClock(result.startMs)}</span>
        </div>

        <div className="truncate text-xs text-muted">
          {result.channelTitle}
          {result.videoTitle ? ` — ${result.videoTitle}` : ""}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <button
            type="button"
            onClick={() => setShowReading((v) => !v)}
            className="text-accent hover:underline"
          >
            {showReading ? "Hide reading" : "Show reading"}
          </button>
          <a
            href={youtubeTimestampUrl(result.ytVideoId, result.startMs)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent hover:underline"
          >
            Open on YouTube ↗
          </a>
          {canSave && (
            <button
              type="button"
              onClick={onSave}
              disabled={saving || saved}
              className="text-muted hover:text-foreground disabled:opacity-60"
            >
              {saved ? "Saved ✓" : saving ? "Saving…" : "Save word"}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
