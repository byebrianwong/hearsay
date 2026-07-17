import { createClient } from "@supabase/supabase-js";
import { DB_SCHEMA } from "./schema";

/**
 * Secret-key (service_role) Supabase client. Bypasses RLS — SERVER ONLY. Used to enqueue jobs
 * and read corpus stats without a user session. Never import this into client components.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY for the admin client.",
    );
  }
  return createClient(url, secretKey, {
    db: { schema: DB_SCHEMA },
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
