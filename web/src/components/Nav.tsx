import Link from "next/link";
import { authDisabled } from "@/lib/auth-mode";

/** Top nav for authenticated pages. Sign-out posts to the route handler. */
export function Nav() {
  return (
    <header className="border-b border-border">
      <nav className="mx-auto flex max-w-3xl items-center gap-4 px-4 py-3 text-sm">
        <Link href="/" className="font-semibold tracking-tight">
          hearsay
        </Link>
        <div className="flex-1" />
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
      </nav>
    </header>
  );
}
