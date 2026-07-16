"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { retryJob } from "@/app/actions";
import type { Job } from "@/lib/types";

const STATUS_STYLE: Record<Job["status"], string> = {
  queued: "text-amber-500",
  running: "text-blue-500",
  done: "text-green-500",
  failed: "text-red-500",
};

function duration(job: Job): string | null {
  if (!job.started_at) return null;
  const end = job.finished_at ? new Date(job.finished_at) : new Date();
  const ms = end.getTime() - new Date(job.started_at).getTime();
  if (ms < 0) return null;
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

function summarizePayload(job: Job): string {
  const p = job.payload as Record<string, unknown>;
  if (job.type === "index_channel") return String(p.yt_channel_id ?? "");
  if (job.type === "index_video") return String(p.yt_video_id ?? "");
  if (job.type === "deepen_word") return `${p.word ?? ""} (${p.language ?? ""})`;
  return "";
}

export function JobRow({ job }: { job: Job }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const dur = duration(job);

  async function onRetry() {
    setBusy(true);
    const res = await retryJob(job.id);
    setBusy(false);
    if (res.ok) router.refresh();
  }

  return (
    <li className="flex flex-col gap-1 rounded-lg border border-border bg-card p-3 text-sm">
      <div className="flex items-center gap-2">
        <span className="font-mono text-xs">{job.type}</span>
        <span className={`text-xs font-medium ${STATUS_STYLE[job.status]}`}>{job.status}</span>
        <span className="cjk truncate text-muted">{summarizePayload(job)}</span>
        <div className="flex-1" />
        {job.attempts > 0 && <span className="text-xs text-muted">×{job.attempts}</span>}
        {dur && <span className="text-xs text-muted">{dur}</span>}
        {job.status === "failed" && (
          <button
            type="button"
            onClick={onRetry}
            disabled={busy}
            className="text-xs text-accent hover:underline disabled:opacity-50"
          >
            Retry
          </button>
        )}
      </div>
      {job.error && <p className="text-xs text-red-500">{job.error}</p>}
      {job.result && (
        <p className="text-xs text-muted">
          {Object.entries(job.result as Record<string, unknown>)
            .map(([k, v]) => `${k}: ${v}`)
            .join(" · ")}
        </p>
      )}
    </li>
  );
}
