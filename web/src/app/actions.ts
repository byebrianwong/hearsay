"use server";

import { revalidatePath } from "next/cache";
import { createClient, isAdmin } from "@/lib/supabase/server";
import { LANGS, type Lang } from "@/lib/types";

type Result = { ok: boolean; error?: string };

function isLang(v: string): v is Lang {
  return (LANGS as string[]).includes(v);
}

/**
 * Every mutation goes through this first. Public visitors get read-only access; only an admin
 * (local no-auth mode, or a signed-in ALLOWED_EMAIL session) may write. This is the real
 * enforcement — hiding buttons in the UI is not security, since a server action is a POST
 * endpoint anyone could invoke directly.
 */
async function requireAdmin(): Promise<Result | null> {
  if (await isAdmin()) return null;
  return { ok: false, error: "Sign in as the owner to make changes." };
}

/** Extract a YouTube channel identifier (UC… id, @handle, or path) from a URL or raw string. */
function parseChannelRef(input: string): string {
  const s = input.trim();
  const chan = s.match(/channel\/(UC[\w-]+)/);
  if (chan) return chan[1];
  const handle = s.match(/@([\w.-]+)/);
  if (handle) return `@${handle[1]}`;
  const custom = s.match(/youtube\.com\/(?:c|user)\/([\w.-]+)/);
  if (custom) return custom[1];
  return s; // assume it is already an id or handle
}

// ---- Saved words -----------------------------------------------------------

export async function saveWord(word: string, language: string, notes?: string): Promise<Result> {
  const denied = await requireAdmin();
  if (denied) return denied;
  if (!word.trim()) return { ok: false, error: "empty word" };
  if (!isLang(language)) return { ok: false, error: "bad language" };
  const supabase = await createClient();
  const { error } = await supabase
    .from("saved_words")
    .upsert(
      { word: word.trim(), language, notes: notes?.trim() || null },
      { onConflict: "word,language", ignoreDuplicates: true },
    );
  if (error) return { ok: false, error: error.message };
  revalidatePath("/saved");
  return { ok: true };
}

export async function deleteSavedWord(id: string): Promise<Result> {
  const denied = await requireAdmin();
  if (denied) return denied;
  const supabase = await createClient();
  const { error } = await supabase.from("saved_words").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/saved");
  return { ok: true };
}

// ---- Jobs ------------------------------------------------------------------

export async function enqueueDeepen(word: string, language: string): Promise<Result> {
  const denied = await requireAdmin();
  if (denied) return denied;
  if (!word.trim()) return { ok: false, error: "empty word" };
  if (!isLang(language)) return { ok: false, error: "bad language" };
  const supabase = await createClient();
  const { error } = await supabase
    .from("jobs")
    .insert({ type: "deepen_word", payload: { word: word.trim(), language } });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/jobs");
  return { ok: true };
}

export async function retryJob(id: string): Promise<Result> {
  const denied = await requireAdmin();
  if (denied) return denied;
  const supabase = await createClient();
  const { error } = await supabase
    .from("jobs")
    .update({ status: "queued", error: null, started_at: null, finished_at: null })
    .eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/jobs");
  return { ok: true };
}

// ---- Channels --------------------------------------------------------------

export async function addChannel(formData: FormData): Promise<Result> {
  const denied = await requireAdmin();
  if (denied) return denied;
  const ref = String(formData.get("ref") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const language = String(formData.get("language") ?? "");
  const trustTier = Number(formData.get("trust_tier") ?? 2);
  const notes = String(formData.get("notes") ?? "").trim();

  const yt_channel_id = parseChannelRef(ref);
  if (!yt_channel_id) return { ok: false, error: "missing channel reference" };
  if (!isLang(language)) return { ok: false, error: "bad language" };

  const supabase = await createClient();
  const { error } = await supabase.from("channels").upsert(
    {
      yt_channel_id,
      title: title || yt_channel_id,
      language,
      trust_tier: Number.isFinite(trustTier) ? trustTier : 2,
      notes: notes || null,
    },
    { onConflict: "yt_channel_id" },
  );
  if (error) return { ok: false, error: error.message };
  revalidatePath("/channels");
  return { ok: true };
}

export async function setChannelActive(id: string, active: boolean): Promise<Result> {
  const denied = await requireAdmin();
  if (denied) return denied;
  const supabase = await createClient();
  const { error } = await supabase.from("channels").update({ active }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/channels");
  return { ok: true };
}

export async function deleteChannel(id: string): Promise<Result> {
  const denied = await requireAdmin();
  if (denied) return denied;
  const supabase = await createClient();
  const { error } = await supabase.from("channels").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/channels");
  return { ok: true };
}

/** Enqueue an index_channel job for a channel's YouTube id. */
export async function indexChannelNow(ytChannelId: string, limit?: number): Promise<Result> {
  const denied = await requireAdmin();
  if (denied) return denied;
  const supabase = await createClient();
  const payload: Record<string, unknown> = { yt_channel_id: ytChannelId };
  if (limit && Number.isFinite(limit)) payload.limit = limit;
  const { error } = await supabase.from("jobs").insert({ type: "index_channel", payload });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/jobs");
  return { ok: true };
}
