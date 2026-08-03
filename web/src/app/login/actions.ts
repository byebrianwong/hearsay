"use server";

import { createSessionClient } from "@/lib/supabase/server";

type ActionResult = { ok: boolean; error?: string };

/** Send an email OTP, but only to the single allowed email (checked server-side). */
export async function sendOtp(email: string): Promise<ActionResult> {
  const allowed = process.env.ALLOWED_EMAIL?.toLowerCase().trim();
  const target = email.toLowerCase().trim();
  if (!allowed) return { ok: false, error: "Server missing ALLOWED_EMAIL." };
  if (target !== allowed) {
    // Do not reveal the allowed address; generic message.
    return { ok: false, error: "This email is not authorized." };
  }
  const supabase = await createSessionClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: target,
    options: { shouldCreateUser: true },
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/** Verify the emailed code. On success the session cookie is set on the response. */
export async function verifyOtp(email: string, token: string): Promise<ActionResult> {
  const supabase = await createSessionClient();
  const { error } = await supabase.auth.verifyOtp({
    email: email.toLowerCase().trim(),
    token: token.trim(),
    type: "email",
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
