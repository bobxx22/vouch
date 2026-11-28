import { describe, expect, it } from "vitest";

import {
  decodeCursor,
  encodeCursor,
  FEED_SORTS,
  type FeedEntry,
  type FeedSort,
  orderFeed,
  paginateFeed,
} from "./feed";

// Valid base58 strings (no 0, O, I or l), distinct per index.
const address = (index: number) =>
  `Post${String(index).padStart(4, "0").replace(/0/g, "A")}${"1".repeat(36)}`;

function entry(index: number, overrides: Partial<FeedEntry> = {}): FeedEntry {
  return {
    address: address(index),
    createdTs: 1_000 + index,
    deadlineTs: 9_000 - index * 7,
    raised: BigInt(index * 3),
    goal: 100n,
    ...overrides,
  };
}

/** Reads every page the way the client does, following `nextCursor` until it is null. */
function walk(entries: FeedEntry[], sort: FeedSort, limit: number, between?: (page: number) => void) {
  const seen: string[] = [];
  let cursor: string | null = null;
  let pages = 0;
  do {
    const result: { page: FeedEntry[]; nextCursor: string | null } = paginateFeed(
      entries,
      sort,
      cursor ? decodeCursor(cursor) : undefined,
      limit,
    );
    seen.push(...result.page.map((item) => item.address));
    cursor = result.nextCursor;
    pages += 1;
    between?.(pages);
    if (pages > 100) throw new Error("runaway pagination");
  } while (cursor);
  return { seen, pages };
}

describe("feed order", () => {
  const entries = Array.from({ length: 23 }, (_, index) => entry(index));

  it.each(FEED_SORTS)("walks every post exactly once (%s)", (sort) => {
    const { seen, pages } = walk(entries, sort, 5);
    expect(pages).toBe(5);
    expect(seen).toEqual(orderFeed(entries, sort).map((item) => item.address));
    expect(new Set(seen).size).toBe(entries.length);
  });

  it("puts the newest first, the earliest deadline first, the best funded first", () => {
    expect(orderFeed(entries, "new")[0]!.address).toBe(address(22));
    expect(orderFeed(entries, "ending")[0]!.address).toBe(address(22));
    expect(orderFeed(entries, "funded")[0]!.address).toBe(address(22));
    expect(orderFeed(entries, "funded").at(-1)!.address).toBe(address(0));
  });

  it("breaks ties by address, so equal keys still have one order", () => {
    const tied = [entry(3, { createdTs: 50 }), entry(1, { createdTs: 50 }), entry(2, { createdTs: 50 })];
    expect(orderFeed(tied, "new").map((item) => item.address)).toEqual([
      address(1),
      address(2),
      address(3),
    ]);
    // A page boundary inside the tie neither repeats nor skips.
    const { seen } = walk(tied, "new", 1);
    expect(seen).toEqual([address(1), address(2), address(3)]);
  });

  it("is not thrown off by a post that appears at the top while someone scrolls", () => {
    const live = [...entries];
    const { seen } = walk(live, "new", 6, (page) => {
      if (page === 1) live.push(entry(99, { createdTs: 999_999 }));
    });
    // The new post is above the first page that was already read: the walk neither repeats
    // anything nor loses a post that existed when it started.
    expect(new Set(seen).size).toBe(seen.length);
    for (const item of entries) expect(seen).toContain(item.address);
    expect(seen).not.toContain(address(99));
  });

  it("keeps going when the post a cursor points at has left the feed", () => {
    const live = [...entries];
    const first = paginateFeed(live, "ending", undefined, 4);
    const lastAddress = first.page.at(-1)!.address;
    live.splice(
      live.findIndex((item) => item.address === lastAddress),
      1,
    );
    const second = paginateFeed(live, "ending", decodeCursor(first.nextCursor!), 4);
    expect(second.page.map((item) => item.address)).toEqual(
      orderFeed(entries, "ending")
        .slice(4, 8)
        .map((item) => item.address),
    );
  });

  it("ends with a null cursor, also when the last page is exactly full", () => {
    const ten = entries.slice(0, 10);
    const first = paginateFeed(ten, "new", undefined, 5);
    const second = paginateFeed(ten, "new", decodeCursor(first.nextCursor!), 5);
    expect(second.page).toHaveLength(5);
    expect(second.nextCursor).toBeNull();
    expect(paginateFeed([], "new", undefined, 5)).toEqual({ page: [], nextCursor: null });
  });

  it("refuses a cursor made for another order", () => {
    const { nextCursor } = paginateFeed(entries, "new", undefined, 5);
    expect(() => paginateFeed(entries, "ending", decodeCursor(nextCursor!), 5)).toThrow();
  });
});

describe("feed cursors", () => {
  it("round-trips", () => {
    const cursor = { sort: "funded" as const, key: 123_456_789_012_345_678_901n, address: address(7) };
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
  });

  it("rejects anything that is not exactly a cursor", () => {
    const valid = encodeCursor({ sort: "new", key: 5n, address: address(1) });
    const forge = (value: unknown) =>
      btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    for (const bad of [
      "",
      "not base64!",
      valid + "%",
      "x".repeat(500),
      forge({ v: 2, s: "new", k: "5", a: address(1) }),
      forge({ v: 1, s: "hot", k: "5", a: address(1) }),
      forge({ v: 1, s: "new", k: "-5", a: address(1) }),
      forge({ v: 1, s: "new", k: "5", a: "0OIl" + "1".repeat(40) }),
      forge({ v: 1, s: "new", k: 5, a: address(1) }),
      forge(["new", "5"]),
      forge(null),
    ]) {
      expect(decodeCursor(bad)).toBeUndefined();
    }
  });
});
