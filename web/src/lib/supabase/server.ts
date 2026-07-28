import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { DB_SCHEMA } from "./schema";
import { createAdminClient } from "./admin";
import { authDisabled } from "../auth-mode";

/**
 * Server Supabase client for Server Components, Route Handlers, and Server Actions.
 * Reads/writes the session cookie so requests run as the signed-in owner (RLS enforced).
 * When auth is disabled, returns the secret-key client instead (bypasses RLS, no session) so
 * the single-user app works without login — see lib/auth-mode.ts.
 */
export async function createClient() {
  if (authDisabled()) return createAdminClient();

  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      db: { schema: DB_SCHEMA },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Called from a Server Component: the middleware refreshes the session cookie,
            // so this is safe to ignore.
          }
        },
      },
    },
  );
}
