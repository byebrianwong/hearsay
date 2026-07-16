import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Phase 0 acceptance: a trivial DB round-trip through the app (RLS-scoped owner session). */
export async function GET() {
  try {
    const supabase = await createClient();
    // corpus_stats is a stable, RLS-safe read; empty DB returns [].
    const { error } = await supabase.rpc("corpus_stats");
    if (error) {
      return NextResponse.json({ ok: false, db: false, error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, db: true });
  } catch (e) {
    const message = e instanceof Error ? e.message : "unknown";
    return NextResponse.json({ ok: false, db: false, error: message }, { status: 500 });
  }
}
