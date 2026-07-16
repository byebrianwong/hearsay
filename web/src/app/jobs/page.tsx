import { Nav } from "@/components/Nav";
import { JobRow } from "@/components/JobRow";
import { createClient } from "@/lib/supabase/server";
import type { Job } from "@/lib/types";

export const dynamic = "force-dynamic";

async function loadJobs(): Promise<Job[]> {
  try {
    const supabase = await createClient();
    const { data } = await supabase
      .from("jobs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);
    return (data as Job[] | null) ?? [];
  } catch {
    return [];
  }
}

export default async function JobsPage() {
  const jobs = await loadJobs();
  const active = jobs.filter((j) => j.status === "queued" || j.status === "running").length;

  return (
    <>
      <Nav />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-6">
        <div className="flex items-baseline justify-between">
          <h1 className="text-xl font-semibold tracking-tight">Jobs</h1>
          {active > 0 && <span className="text-sm text-muted">{active} active</span>}
        </div>
        <p className="text-xs text-muted">
          The worker (running on the Mac) polls this queue every 30s. Failed jobs can be retried.
        </p>
        {jobs.length === 0 ? (
          <p className="text-muted">No jobs yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {jobs.map((j) => (
              <JobRow key={j.id} job={j} />
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
