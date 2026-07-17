import { createBrowserClient } from "@supabase/ssr";
import { DB_SCHEMA } from "./schema";

/** Browser Supabase client. Uses the anon key; all access is RLS-scoped to the owner. */
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { db: { schema: DB_SCHEMA } },
  );
}
