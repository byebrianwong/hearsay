import { Nav } from "@/components/Nav";
import { ChannelForm } from "@/components/ChannelForm";
import { ChannelRow, type ChannelStat } from "@/components/ChannelRow";
import { createClient } from "@/lib/supabase/server";
import type { Channel } from "@/lib/types";

export const dynamic = "force-dynamic";

type StatRow = {
  channel_id: string;
  videos: number;
  indexed: number;
  failed: number;
  segments: number;
};

async function load(): Promise<{ channels: Channel[]; stats: Map<string, ChannelStat> }> {
  try {
    const supabase = await createClient();
    const [channelsRes, statsRes] = await Promise.all([
      supabase.from("channels").select("*").order("created_at", { ascending: false }),
      supabase.rpc("channel_stats"),
    ]);
    const stats = new Map<string, ChannelStat>();
    for (const s of (statsRes.data as StatRow[] | null) ?? []) {
      stats.set(s.channel_id, {
        videos: Number(s.videos),
        indexed: Number(s.indexed),
        failed: Number(s.failed),
        segments: Number(s.segments),
      });
    }
    return { channels: (channelsRes.data as Channel[] | null) ?? [], stats };
  } catch {
    return { channels: [], stats: new Map() };
  }
}

export default async function ChannelsPage() {
  const { channels, stats } = await load();
  return (
    <>
      <Nav />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-6">
        <h1 className="text-xl font-semibold tracking-tight">Channels</h1>
        <ChannelForm />
        {channels.length === 0 ? (
          <p className="text-muted">
            No channels yet. Add one above, then “Index now” to enqueue an indexing job for the
            worker.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {channels.map((c) => (
              <ChannelRow key={c.id} channel={c} stat={stats.get(c.id)} />
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
