"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { deleteChannel, indexChannelNow, setChannelActive } from "@/app/actions";
import { LANG_LABEL, type Channel } from "@/lib/types";

export type ChannelStat = {
  videos: number;
  indexed: number;
  failed: number;
  segments: number;
};

export function ChannelRow({ channel, stat }: { channel: Channel; stat?: ChannelStat }) {
  const router = useRouter();
  const [active, setActive] = useState(channel.active);
  const [msg, setMsg] = useState<string | null>(null);
  const [removed, setRemoved] = useState(false);
  if (removed) return null;

  async function toggle() {
    const next = !active;
    setActive(next);
    const res = await setChannelActive(channel.id, next);
    if (!res.ok) setActive(!next);
  }

  async function index() {
    setMsg("Queuing…");
    const res = await indexChannelNow(channel.yt_channel_id);
    setMsg(res.ok ? "Queued ✓" : res.error ?? "Failed");
    router.refresh();
  }

  async function remove() {
    if (!confirm(`Remove channel "${channel.title}"? Indexed videos are kept.`)) return;
    const res = await deleteChannel(channel.id);
    if (res.ok) setRemoved(true);
  }

  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
      <div className="flex items-center gap-2">
        <span className="cjk font-medium">{channel.title}</span>
        <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted">
          {LANG_LABEL[channel.language]}
        </span>
        <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted">
          tier {channel.trust_tier}
        </span>
        {!active && (
          <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted">
            inactive
          </span>
        )}
        <div className="flex-1" />
        <code className="truncate text-xs text-muted">{channel.yt_channel_id}</code>
      </div>

      {stat && (
        <div className="text-xs text-muted">
          {stat.indexed}/{stat.videos} videos indexed · {stat.segments.toLocaleString()} segments
          {stat.failed > 0 && ` · ${stat.failed} failed`}
        </div>
      )}
      {channel.notes && <div className="text-xs text-muted">{channel.notes}</div>}

      <div className="flex flex-wrap items-center gap-3 text-xs">
        <button type="button" onClick={index} className="text-accent hover:underline">
          Index now
        </button>
        <button type="button" onClick={toggle} className="text-muted hover:text-foreground">
          {active ? "Deactivate" : "Activate"}
        </button>
        <button type="button" onClick={remove} className="text-muted hover:text-red-500">
          Remove
        </button>
        {msg && <span className="text-muted">{msg}</span>}
      </div>
    </li>
  );
}
