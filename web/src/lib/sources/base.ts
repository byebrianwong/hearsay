import type { Lang, UsageResult } from "../types";

/**
 * External source adapter (HANDOFF section 11). All adapters are server-side, fail soft,
 * respect the 3s abort signal, and return zero or more UsageResults (trustTier always 4).
 */
export interface SourceAdapter {
  name: Exclude<UsageResult["source"], "corpus">;
  supports(lang: Lang): boolean;
  fetch(query: string, lang: Lang, signal: AbortSignal): Promise<UsageResult[]>;
}

/** GET JSON with an abort signal. Throws on non-2xx or abort; callers fail soft. */
export async function getJson<T = unknown>(
  url: string,
  signal: AbortSignal,
  headers?: Record<string, string>,
): Promise<T> {
  const res = await fetch(url, {
    signal,
    headers: { accept: "application/json", ...headers },
  });
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return (await res.json()) as T;
}

/** Tatoeba/other language codes. */
export const ISO3: Record<Lang, string> = { ja: "jpn", yue: "yue", cmn: "cmn" };
