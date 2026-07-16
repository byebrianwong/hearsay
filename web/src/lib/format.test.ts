import { describe, expect, it } from "vitest";
import { embedWindow, readingSpace, youtubeTimestampUrl } from "./format";

describe("embedWindow", () => {
  it("pads start by -1s (min 0) and end by +2s (section 12)", () => {
    expect(embedWindow(10_000, 13_000)).toEqual({ startS: 9, endS: 15 });
  });

  it("clamps start to 0", () => {
    expect(embedWindow(200, 1_400)).toEqual({ startS: 0, endS: 4 });
  });
});

describe("youtubeTimestampUrl", () => {
  it("builds a youtu.be link at the floored start second", () => {
    expect(youtubeTimestampUrl("abc123", 65_400)).toBe("https://youtu.be/abc123?t=65");
  });
});

describe("readingSpace", () => {
  it("spaces pinyin, leaves ja alone", () => {
    expect(readingSpace("mei2guan1xi5", "cmn")).toBe("mei2 guan1 xi5");
    expect(readingSpace("たべる", "ja")).toBe("たべる");
  });
});
