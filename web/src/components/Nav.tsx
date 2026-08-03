import Link from "next/link";
import { isAdmin } from "@/lib/supabase/server";
import { authDisabled } from "@/lib/auth-mode";

/** Top nav. Admin sees Saved/Channels/Jobs + sign-out; public sees a Sign-in link. */
export async function Nav() {
  const admin = await isAdmin();

  return (
    <header className="border-b border-border">
      <nav className="mx-auto flex max-w-3xl items-center gap-4 px-4 py-3 text-sm">
        <Link href="/" className="font-semibold tracking-tight">
          hearsay
        </Link>
        <div className="flex-1" />
        {admin ? (
          <>
            <Link href="/saved" className="text-muted hover:text-foreground">
              Saved
            </Link>
            <Link href="/channels" className="text-muted hover:text-foreground">
              Channels
            </Link>
            <Link href="/jobs" className="text-muted hover:text-foreground">
              Jobs
            </Link>
            {!authDisabled() && (
              <form action="/auth/signout" method="post">
                <button type="submit" className="text-muted hover:text-foreground">
                  Sign out
                </button>
              </form>
            )}
          </>
        ) : (
          <Link href="/login" className="text-muted hover:text-foreground">
            Sign in
          </Link>
        )}
      </nav>
    </header>
  );
}
