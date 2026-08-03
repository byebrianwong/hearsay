import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cache } from "react";
import { DB_SCHEMA } from "./schema";
import { createAdminClient } from "./admin";
import { authDisabled } from "../auth-mode";

/**
 * Data client for Server Components / Route Handlers / Server Actions. Uses the secret key
 * (bypasses RLS) so the public can READ the corpus without a session. Authorization is done in
 * the app, not RLS: writes go through requireAdmin() (app/actions.ts) and admin-only pages are
 * gated in middleware. SERVER ONLY — the secret key never reaches the browser.
 */
export async function createClient() {
  return createAdminClient();
}

/**
 * Session (cookie) client for the auth flow only: OTP sign-in, sign-out, and reading the
 * current user. Uses the publishable key and the request cookies.
 */
export async function createSessionClient() {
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
            // Called from a Server Component: middleware refreshes the cookie, so ignore.
          }
        },
      },
    },
  );
}

/**
 * True for an admin viewer: the local no-auth mode, or a signed-in session whose email equals
 * ALLOWED_EMAIL. Memoized per request (getUser validates the token over the network). Used to
 * gate write actions and to progressively reveal admin UI; public visitors get read-only.
 */
export const isAdmin = cache(async (): Promise<boolean> => {
  if (authDisabled()) return true;
  try {
    const supabase = await createSessionClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const allowed = process.env.ALLOWED_EMAIL?.toLowerCase();
    return !!user?.email && !!allowed && user.email.toLowerCase() === allowed;
  } catch {
    return false;
  }
});
