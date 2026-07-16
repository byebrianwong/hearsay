import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeText } from "../normalize";
import type { Lang, UsageResult } from "../types";
import type { SourceAdapter } from "./base";
import { immersionKit } from "./adapters/immersionkit";
import { nadeshiko } from "./adapters/nadeshiko";
import { filmot } from "./adapters/filmot";
import { tatoeba } from "./adapters/tatoeba";

export type { SourceAdapter } from "./base";

// All adapters are fail-soft and time-limited; disabled ones (missing key) return [].
export const adapters: SourceAdapter[] = [immersionKit, nadeshiko, filmot, tatoeba];

const TIMEOUT_MS = 3000;
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** cache_key = sha256(source || language || normalized query). */
async function cacheKey(source: string, lang: Lang, normQuery: string): Promise<string> {
  return sha256Hex(`${source}::${lang}::${normQuery}`);
}

/**
 * Fan out to every adapter that supports `lang`, each with an independent 3s timeout, and
 * merge results. Never throws: a failing/slow adapter yields nothing and does not affect the
 * others (Promise.allSettled). Responses are cached per (source, lang, normalized query).
 */
export async function searchExternal(
  supabase: SupabaseClient,
  rawQuery: string,
  langs: Lang[],
): Promise<UsageResult[]> {
  const jobs: Promise<UsageResult[]>[] = [];

  for (const lang of langs) {
    const normQuery = normalizeText(rawQuery, lang);
    for (const adapter of adapters) {
      if (!adapter.supports(lang)) continue;
      jobs.push(fetchOneCached(supabase, adapter, rawQuery, normQuery, lang));
    }
  }

  const settled = await Promise.allSettled(jobs);
  const out: UsageResult[] = [];
  for (const s of settled) {
    if (s.status === "fulfilled") out.push(...s.value);
  }
  return out;
}

async function fetchOneCached(
  supabase: SupabaseClient,
  adapter: SourceAdapter,
  rawQuery: string,
  normQuery: string,
  lang: Lang,
): Promise<UsageResult[]> {
  const key = await cacheKey(adapter.name, lang, normQuery);

  // Cache read (fail-soft: any error just skips the cache).
  try {
    const { data } = await supabase
      .from("external_cache")
      .select("response, fetched_at")
      .eq("cache_key", key)
      .maybeSingle();
    if (data?.fetched_at) {
      const age = Date.now() - new Date(data.fetched_at).getTime();
      if (age < CACHE_TTL_MS) return (data.response as UsageResult[]) ?? [];
    }
  } catch {
    // ignore cache errors
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let results: UsageResult[] = [];
  try {
    results = await adapter.fetch(rawQuery, lang, controller.signal);
  } catch {
    return []; // fail soft
  } finally {
    clearTimeout(timer);
  }

  // Cache write (best effort).
  try {
    await supabase.from("external_cache").upsert(
      {
        cache_key: key,
        source: adapter.name,
        response: results,
        fetched_at: new Date().toISOString(),
      },
      { onConflict: "cache_key" },
    );
  } catch {
    // ignore
  }
  return results;
}
