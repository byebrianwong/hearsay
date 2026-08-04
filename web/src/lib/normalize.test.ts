import { describe, expect, it } from "vitest";
import {
  detectReading,
  isEnglishQuery,
  normalizeText,
  prettifyReading,
  toHiragana,
} from "./normalize";

describe("normalizeText", () => {
  it("applies t2s for cmn (沒關係 -> 没关系)", () => {
    expect(normalizeText("沒關係", "cmn")).toBe("没关系");
  });

  it("applies t2s for yue too", () => {
    expect(normalizeText("廣東話", "yue")).toBe("广东话");
  });

  it("never applies t2s for ja (NFKC only)", () => {
    // Traditional characters must be preserved for Japanese.
    expect(normalizeText("沒關係", "ja")).toBe("沒關係");
    expect(normalizeText("食べる", "ja")).toBe("食べる");
  });

  it("applies NFKC (full-width -> half-width) and collapses whitespace", () => {
    expect(normalizeText("Ａ　Ｂ", "ja")).toBe("A B");
    expect(normalizeText("  食べる   ", "ja")).toBe("食べる");
  });
});

describe("toHiragana", () => {
  it("converts katakana to hiragana", () => {
    expect(toHiragana("タベル")).toBe("たべる");
    expect(toHiragana("たべる")).toBe("たべる");
  });
});

describe("detectReading", () => {
  it("ja: kana query -> canonical hiragana", () => {
    expect(detectReading("たべる", "ja")).toBe("たべる");
    expect(detectReading("タベル", "ja")).toBe("たべる");
  });

  it("ja: kanji query is not a reading", () => {
    expect(detectReading("食べる", "ja")).toBeNull();
  });

  it("ja: romaji query converts to a kana reading", () => {
    expect(detectReading("obaachan", "ja")).toBe("おばあちゃん");
    expect(detectReading("taberu", "ja")).toBe("たべる");
    expect(detectReading("SUSHI", "ja")).toBe("すし");
  });

  it("yue: jyutping with spaces -> canonical no-space form", () => {
    expect(detectReading("m4 goi1", "yue")).toBe("m4goi1");
    expect(detectReading("m4goi1", "yue")).toBe("m4goi1");
  });

  it("cmn: toned pinyin -> canonical no-space form", () => {
    expect(detectReading("mei2 guan1 xi5", "cmn")).toBe("mei2guan1xi5");
    expect(detectReading("ni3 hao3", "cmn")).toBe("ni3hao3");
  });

  it("cmn: Han query is not a pinyin reading", () => {
    expect(detectReading("没关系", "cmn")).toBeNull();
  });
});

describe("isEnglishQuery", () => {
  it("detects an English word (latin, not clean romaji) for ja", () => {
    expect(isEnglishQuery("grandma", "ja")).toBe(true);
    expect(isEnglishQuery("water", "ja")).toBe(true);
  });
  it("is false for clean romaji, kana, or non-ja", () => {
    expect(isEnglishQuery("obaachan", "ja")).toBe(false);
    expect(isEnglishQuery("おばあちゃん", "ja")).toBe(false);
    expect(isEnglishQuery("grandma", "cmn")).toBe(false);
  });
});

describe("prettifyReading", () => {
  it("re-spaces pinyin/jyutping for display", () => {
    expect(prettifyReading("mei2guan1xi5", "cmn")).toBe("mei2 guan1 xi5");
    expect(prettifyReading("m4goi1", "yue")).toBe("m4 goi1");
  });

  it("leaves ja readings untouched", () => {
    expect(prettifyReading("たべる", "ja")).toBe("たべる");
  });
});
