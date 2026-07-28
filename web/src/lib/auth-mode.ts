/**
 * When HEARSAY_AUTH_DISABLED=true, the app skips the login gate and reads/writes the database
 * with the server-side secret key (bypassing RLS) instead of an owner session. Intended for
 * local single-user use. Server-only env var — never exposed to the browser.
 *
 * ⚠️ Do NOT enable this on a public deployment: it removes ALL access control, so anyone who
 * can reach the app can search, and trigger writes (add channels, enqueue jobs, save words).
 * Leave it unset in production so Supabase Auth + the ALLOWED_EMAIL gate stay in effect.
 */
export function authDisabled(): boolean {
  return process.env.HEARSAY_AUTH_DISABLED === "true";
}
