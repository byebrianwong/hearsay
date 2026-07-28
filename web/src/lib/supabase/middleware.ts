import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { authDisabled } from "../auth-mode";

/** Paths reachable without a valid owner session. */
const PUBLIC_PREFIXES = ["/login", "/auth"];

function isPublic(pathname: string) {
  return PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

/**
 * Refresh the Supabase session cookie and enforce the single-user gate (HANDOFF section 13):
 * every non-public route requires a session whose email equals ALLOWED_EMAIL. API routes get
 * a JSON 401/403; pages redirect to /login. RLS mirrors this check at the database.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  // No-login mode: let every route through (data is read server-side via the secret key).
  if (authDisabled()) return response;

  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith("/api");

  // Public paths never touch Supabase — keeps /login rendering even before env is configured.
  if (isPublic(pathname)) return response;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const allowedEmail = process.env.ALLOWED_EMAIL?.toLowerCase();

  // Resolve the user; on any misconfiguration/error, degrade to unauthenticated (no 500).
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

  const authorized = !!userEmail && !!allowedEmail && userEmail === allowedEmail;

  if (!authorized) {
    if (isApi) {
      return NextResponse.json(
        { error: userEmail ? "forbidden" : "unauthorized" },
        { status: userEmail ? 403 : 401 },
      );
    }
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    if (userEmail) loginUrl.searchParams.set("error", "forbidden");
    return NextResponse.redirect(loginUrl);
  }

  return response;
}
