import { createClient } from "@supabase/supabase-js";
import { DB_SCHEMA } from "./schema";

/**
 * Service-role Supabase client. Bypasses RLS — SERVER ONLY. Used to enqueue jobs and read
 * corpus stats without a user session. Never import this into client components.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY for the admin client.",
    );
  }
  return createClient(url, serviceKey, {
    db: { schema: DB_SCHEMA },
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
