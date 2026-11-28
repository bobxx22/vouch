import { describe, expect, it } from "vitest";

import { containsPattern, escapeLike, matchRanges, normalizeSearch } from "./search";

describe("normalizeSearch", () => {
  it("folds case in every script, and ё into е", () => {
    expect(normalizeSearch("Собака")).toBe("собака");
    expect(normalizeSearch("ЁЛКА и Ёж")).toBe("елка и еж");
    expect(normalizeSearch("  Vet   BILL\t")).toBe("vet bill");
    expect(normalizeSearch("Straße")).toBe("straße");
  });

  it("treats look-alike forms of a character as one (NFKC)", () => {
    // Full-width letters and a ligature, as phones sometimes produce them.
    expect(normalizeSearch("ＶＥＴ ﬁx")).toBe("vet fix");
  });
});

describe("LIKE patterns", () => {
  it("escapes the characters LIKE gives a meaning to", () => {
    expect(escapeLike("100%")).toBe("100\\%");
    expect(escapeLike("my_name")).toBe("my\\_name");
    expect(escapeLike("back\\slash")).toBe("back\\\\slash");
    expect(escapeLike("plain words")).toBe("plain words");
  });

  it("wraps a folded, escaped query", () => {
    expect(containsPattern("  50% OFF ")).toBe("%50\\% off%");
    expect(containsPattern("Ёлка_2")).toBe("%елка\\_2%");
  });
});

describe("matchRanges", () => {
  it("finds every occurrence regardless of case", () => {
    expect(matchRanges("Vet bill, vet BILL", "VET")).toEqual([
      [0, 3],
      [10, 13],
    ]);
  });

  it("finds Cyrillic, with е and ё alike", () => {
    const text = "Ёлка для собаки. Елка!";
    expect(matchRanges(text, "елка")).toEqual([
      [0, 4],
      [17, 21],
    ]);
    expect(matchRanges("Собака Бобик", "соБАКа")).toEqual([[0, 6]]);
  });

  it("takes the query literally, special characters included", () => {
    expect(matchRanges("a.b axb", "a.b")).toEqual([[0, 3]]);
    expect(matchRanges("cost (50%) [x]", "(50%)")).toEqual([[5, 10]]);
    expect(matchRanges("anything", ".*")).toEqual([]);
  });

  it("matches any run of spaces for a space, and nothing for an empty query", () => {
    expect(matchRanges("vet   bill", "vet bill")).toEqual([[0, 10]]);
    expect(matchRanges("vet bill", "   ")).toEqual([]);
  });
});
