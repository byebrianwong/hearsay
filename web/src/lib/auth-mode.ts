/**
 * Access model:
 *  - Default (HEARSAY_AUTH_DISABLED unset/false): PUBLIC READ + ADMIN WRITE. Anyone can
 *    search and read the corpus; only a signed-in ALLOWED_EMAIL session (admin) can save
 *    words or spend YouTube quota (deepen / index channels). Correct for a public deploy.
 *  - HEARSAY_AUTH_DISABLED=true: NO AUTH — every visitor is treated as admin and data is
 *    read/written with the server-side secret key. For LOCAL single-user use only.
 *    ⚠️ Never enable on a public deployment: it removes all write protection.
 *
 * Server-only env var — never exposed to the browser. Reads that serve the public go through
 * the secret key server-side (see lib/supabase/server.ts); writes are gated by requireAdmin()
 * in app/actions.ts and admin-only pages are gated in middleware.
 */
export function authDisabled(): boolean {
  return process.env.HEARSAY_AUTH_DISABLED === "true";
}
