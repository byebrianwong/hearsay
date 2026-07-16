"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { addChannel } from "@/app/actions";
import { LANGS, LANG_LABEL } from "@/lib/types";

export function ChannelForm() {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await addChannel(new FormData(e.currentTarget));
    setBusy(false);
    if (res.ok) {
      formRef.current?.reset();
      router.refresh();
    } else {
      setError(res.error ?? "Failed to add channel.");
    }
  }

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3"
    >
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <input
          name="ref"
          required
          placeholder="Channel URL, @handle, or UC… id"
          className="rounded-md border border-border bg-transparent px-3 py-2 text-sm outline-none focus:border-accent"
        />
        <input
          name="title"
          placeholder="Display name (optional)"
          className="rounded-md border border-border bg-transparent px-3 py-2 text-sm outline-none focus:border-accent"
        />
        <select
          name="language"
          defaultValue="ja"
          className="rounded-md border border-border bg-card px-3 py-2 text-sm outline-none focus:border-accent"
        >
          {LANGS.map((l) => (
            <option key={l} value={l}>
              {LANG_LABEL[l]}
            </option>
          ))}
        </select>
        <select
          name="trust_tier"
          defaultValue="2"
          className="rounded-md border border-border bg-card px-3 py-2 text-sm outline-none focus:border-accent"
        >
          <option value="1">Trust tier 1 (manual captions)</option>
          <option value="2">Trust tier 2 (ASR / default)</option>
          <option value="3">Trust tier 3 (auto / discovered)</option>
        </select>
      </div>
      <input
        name="notes"
        placeholder="Notes (optional)"
        className="rounded-md border border-border bg-transparent px-3 py-2 text-sm outline-none focus:border-accent"
      />
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-neutral-900"
        >
          {busy ? "Adding…" : "Add channel"}
        </button>
        {error && <span className="text-sm text-red-500">{error}</span>}
      </div>
    </form>
  );
}
