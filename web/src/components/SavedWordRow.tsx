"use client";

import { useState } from "react";
import Link from "next/link";
import { deleteSavedWord } from "@/app/actions";
import { LANG_LABEL, type SavedWord } from "@/lib/types";

export function SavedWordRow({ word }: { word: SavedWord }) {
  const [deleted, setDeleted] = useState(false);
  const [busy, setBusy] = useState(false);
  if (deleted) return null;

  async function onDelete() {
    setBusy(true);
    const res = await deleteSavedWord(word.id);
    if (res.ok) setDeleted(true);
    else setBusy(false);
  }

  return (
    <li className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2">
      <Link
        href={`/search?q=${encodeURIComponent(word.word)}&lang=${word.language}`}
        className="cjk text-lg hover:text-accent"
      >
        {word.word}
      </Link>
      <span className="text-xs text-muted">{LANG_LABEL[word.language]}</span>
      {word.notes && <span className="truncate text-sm text-muted">— {word.notes}</span>}
      <div className="flex-1" />
      <Link
        href={`/search?q=${encodeURIComponent(word.word)}&lang=${word.language}`}
        className="text-xs text-accent hover:underline"
      >
        Search
      </Link>
      <button
        type="button"
        onClick={onDelete}
        disabled={busy}
        className="text-xs text-muted hover:text-red-500 disabled:opacity-50"
      >
        Delete
      </button>
    </li>
  );
}
