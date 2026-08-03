import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { authDisabled } from "../auth-mode";

/**
 * Admin-only areas. Everything else (/, /search, /login, /auth, /api/search, /api/health,
 * static) is public read-only, so anyone can try the app. Writes are separately enforced in
 * the server actions via requireAdmin().
 */
const ADMIN_PREFIXES = ["/channels", "/jobs", "/saved"];

function needsAdmin(pathname: string) {
  return ADMIN_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

function isAuthPath(pathname: string) {
  return pathname === "/login" || pathname.startsWith("/auth/");
}

/**
 * Refreshes the Supabase session cookie on every request (so a signed-in admin stays logged in
 * while browsing public pages) and gates the admin-only areas: an unauthenticated visitor to
 * /channels, /jobs, or /saved is redirected to /login. Public pages pass through.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  // No-login mode (local single-user): let every route through.
  if (authDisabled()) return response;

  const { pathname } = request.nextUrl;

  // Auth pages never need Supabase — keeps /login rendering even before env is configured.
  if (isAuthPath(pathname)) return response;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const allowedEmail = process.env.ALLOWED_EMAIL?.toLowerCase();

  // Refresh the session and resolve the user. On any misconfiguration/error, treat as anon.
  let userEmail: string | null = null;
  if (url && publishableKey) {
    try {
      const supabase = createServerClient(url, publishableKey, {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
            response = NextResponse.next({ request });
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options),
            );
          },
        },
      });
      // Do not run code between createServerClient and getUser().
      const {
        data: { user },
      } = await supabase.auth.getUser();
      userEmail = user?.email?.toLowerCase() ?? null;
    } catch {
      userEmail = null;
    }
  }

  // Only the admin areas are gated. Public pages just get the refreshed session.
  if (needsAdmin(pathname)) {
    const authorized = !!userEmail && !!allowedEmail && userEmail === allowedEmail;
    if (!authorized) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/login";
      loginUrl.searchParams.set("next", pathname);
      if (userEmail) loginUrl.searchParams.set("error", "forbidden");
      return NextResponse.redirect(loginUrl);
    }
  }

  return response;
}
