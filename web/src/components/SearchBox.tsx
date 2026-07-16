"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LANGS, LANG_LABEL, type Lang } from "@/lib/types";

const OPTIONS: { value: Lang | "all"; label: string }[] = [
  { value: "all", label: "All" },
  ...LANGS.map((l) => ({ value: l, label: LANG_LABEL[l] })),
];

export function SearchBox({
  initialQuery = "",
  initialLang = "all",
  autoFocus = false,
}: {
  initialQuery?: string;
  initialLang?: Lang | "all";
  autoFocus?: boolean;
}) {
  const router = useRouter();
  const [q, setQ] = useState(initialQuery);
  const [lang, setLang] = useState<Lang | "all">(initialLang);
  const inputRef = useRef<HTMLInputElement>(null);

  // "/" focuses the input from anywhere (unless already typing).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "/" && document.activeElement?.tagName !== "INPUT") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const query = q.trim();
    if (!query) return;
    router.push(`/search?q=${encodeURIComponent(query)}&lang=${lang}`);
  }

  return (
    <form onSubmit={submit} className="flex w-full flex-col gap-2 sm:flex-row">
      <input
        ref={inputRef}
        autoFocus={autoFocus}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Type a word or phrase…  (press /)"
        className="cjk flex-1 rounded-md border border-border bg-transparent px-4 py-3 text-lg outline-none focus:border-accent"
        aria-label="Search query"
      />
      <div className="flex gap-2">
        <select
          value={lang}
          onChange={(e) => setLang(e.target.value as Lang | "all")}
          className="rounded-md border border-border bg-card px-3 py-3 text-sm outline-none focus:border-accent"
          aria-label="Language"
        >
          {OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="rounded-md bg-neutral-900 px-5 py-3 text-sm font-medium text-white dark:bg-white dark:text-neutral-900"
        >
          Search
        </button>
      </div>
    </form>
  );
}
