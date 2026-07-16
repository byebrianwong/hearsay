import { describe, expect, it } from "vitest";
import { applyDiversity, computeHighlight } from "./search";
import type { CorpusSearchRow } from "./types";

function row(over: Partial<CorpusSearchRow>): CorpusSearchRow {
  return {
    segment_id: 1,
    video_id: "v",
    idx: 0,
    start_ms: 0,
    end_ms: 3000,
    language: "ja",
    seg_text: "",
    text_norm: "",
    match_type: "phrase",
    matched_token_idx: null,
    matched_surface: null,
    n_tokens: 3,
    yt_video_id: "yt",
    video_title: null,
    transcript_source: null,
    channel_id: "c",
    channel_title: "",
    effective_tier: 2,
    ...over,
  };
}

describe("computeHighlight", () => {
  it("highlights the matched token surface (conjugated form)", () => {
    // Query 食べる (dict form); matched token surface is 食べ.
    const r = row({ seg_text: "私は食べました", matched_surface: "食べ", match_type: "lemma" });
    expect(computeHighlight(r, "食べる", "食べる")).toEqual([2, 4]);
  });

  it("maps a normalized phrase back to display text when lengths align", () => {
    // Display is Traditional, normalized (t2s) is Simplified; same length, so index maps 1:1.
    const r = row({ seg_text: "沒關係啦", text_norm: "没关系啦", match_type: "phrase" });
    expect(computeHighlight(r, "没关系", "没关系")).toEqual([0, 3]);
  });

  it("falls back to the raw query occurrence in display text", () => {
    const r = row({ seg_text: "これはおばあちゃんです", match_type: "phrase" });
    expect(computeHighlight(r, "おばあちゃん", "おばあちゃん")).toEqual([3, 9]);
  });

  it("returns null when nothing is locatable", () => {
    const r = row({ seg_text: "abc", text_norm: "xyz" });
    expect(computeHighlight(r, "qqq", "qqq")).toBeNull();
  });
});

describe("applyDiversity", () => {
  it("caps a channel to 3 in the top 10 when other channels can fill the slots", () => {
    // Dominant channel A (5), plus 5 other channels with 2 each — enough diversity that the
    // top 10 need not include A's 4th/5th clips.
    const others = ["B", "C", "D", "E", "F"].flatMap((c) => [
      { channelId: c, n: 0 },
      { channelId: c, n: 1 },
    ]);
    const rows = [
      ...Array.from({ length: 5 }, (_, i) => ({ channelId: "A", n: i })),
      ...others,
    ];
    const out = applyDiversity(rows);
    const aInTop10 = out.slice(0, 10).filter((r) => r.channelId === "A").length;
    expect(aInTop10).toBeLessThanOrEqual(3);
    // Nothing is dropped; A's deferred clips are appended after, not lost.
    expect(out.length).toBe(rows.length);
    expect(out.filter((r) => r.channelId === "A").length).toBe(5);
  });

  it("backfills with a dominant channel when there is nothing else to show", () => {
    // Only two channels: after diversity, remaining slots are backfilled rather than left empty.
    const rows = [
      ...Array.from({ length: 5 }, () => ({ channelId: "A" })),
      ...Array.from({ length: 2 }, () => ({ channelId: "B" })),
    ];
    const out = applyDiversity(rows);
    expect(out.length).toBe(7); // nothing dropped
  });
});
