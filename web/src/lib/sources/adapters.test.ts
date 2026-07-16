import { afterEach, describe, expect, it, vi } from "vitest";
import { immersionKit } from "./adapters/immersionkit";
import { tatoeba } from "./adapters/tatoeba";
import { nadeshiko } from "./adapters/nadeshiko";
import { filmot } from "./adapters/filmot";

function mockJson(payload: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => payload }) as unknown as Response),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.NADESHIKO_API_KEY;
  delete process.env.RAPIDAPI_KEY;
});

const signal = new AbortController().signal;

describe("immersionKit", () => {
  it("supports only ja", () => {
    expect(immersionKit.supports("ja")).toBe(true);
    expect(immersionKit.supports("cmn")).toBe(false);
  });

  it("maps examples to UsageResults with audio media", async () => {
    mockJson({
      data: [
        { examples: [{ sentence: "食べる", translation: "to eat", sound: "https://x/a.mp3" }] },
      ],
    });
    const res = await immersionKit.fetch("食べる", "ja", signal);
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({
      text: "食べる",
      translation: "to eat",
      source: "immersionkit",
      trustTier: 4,
      media: { kind: "audio_url", url: "https://x/a.mp3" },
    });
  });
});

describe("tatoeba", () => {
  it("maps results and picks the English translation + audio", async () => {
    mockJson({
      results: [
        {
          id: 42,
          text: "唔該",
          translations: [[{ text: "thanks", lang: "eng" }]],
          audios: [{ id: 1 }],
        },
      ],
    });
    const res = await tatoeba.fetch("唔該", "yue", signal);
    expect(res[0]).toMatchObject({
      text: "唔該",
      translation: "thanks",
      source: "tatoeba",
      media: { kind: "audio_url", url: "https://tatoeba.org/en/audio/download/42" },
      attributionUrl: "https://tatoeba.org/en/sentences/show/42",
    });
  });
});

describe("key-gated adapters no-op without a key", () => {
  it("nadeshiko returns [] without NADESHIKO_API_KEY", async () => {
    expect(await nadeshiko.fetch("x", "ja", signal)).toEqual([]);
  });
  it("filmot returns [] without RAPIDAPI_KEY", async () => {
    expect(await filmot.fetch("x", "cmn", signal)).toEqual([]);
  });
});
