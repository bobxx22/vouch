/**
 * Ordering and cursor pagination of the feed.
 *
 * The feed is built from program accounts and sorted on the server. Pages are cut with a
 * keyset cursor: the sort key and the address of the last post a page ended with. The next
 * page starts strictly after that position in one total order (the sort key, then the
 * address as a tie-break), so:
 *
 * - a page never repeats a post of an earlier page while the keys stay the same, which they
 *   always do for "newest" and "ending soon" (creation time and deadline are fixed on-chain);
 * - a new post landing at the top while someone scrolls does not shift the later pages;
 * - the cursor does not need the post it points at to still exist (a post that closed in
 *   between simply drops out).
 *
 * The keys of "almost funded" and "most raised" move as money comes in, so a post can move
 * across the cursor between two pages. The client removes repeats by address, which is the
 * one guarantee that holds for every order.
 *
 * No browser or server imports: the route and the tests use the same functions.
 */

export const FEED_SORTS = ["new", "ending", "funded", "raised"] as const;
export type FeedSort = (typeof FEED_SORTS)[number];

export const FEED_PAGE_DEFAULT = 8;
export const FEED_PAGE_MAX = 50;

/** What the order needs to know about a post. */
export type FeedEntry = {
  address: string;
  createdTs: number;
  deadlineTs: number;
  raised: bigint;
  goal: bigint;
};

/** Larger keys first, except for "ending soon", where the earliest deadline leads. */
const DESCENDING: Record<FeedSort, boolean> = {
  new: true,
  ending: false,
  funded: true,
  raised: true,
};

/** The sort key as an exact integer: no floating point anywhere in the order. */
export function sortKey(entry: FeedEntry, sort: FeedSort): bigint {
  switch (sort) {
    case "new":
      return BigInt(entry.createdTs);
    case "ending":
      return BigInt(entry.deadlineTs);
    case "funded":
      // Parts per million of the goal; a post without a goal sorts as unfunded.
      return entry.goal > 0n ? (entry.raised * 1_000_000n) / entry.goal : 0n;
    case "raised":
      return entry.raised;
  }
}

type Position = { key: bigint; address: string };

export function comparePositions(sort: FeedSort, a: Position, b: Position): number {
  if (a.key !== b.key) {
    const smallerFirst = a.key < b.key ? -1 : 1;
    return DESCENDING[sort] ? -smallerFirst : smallerFirst;
  }
  return a.address < b.address ? -1 : a.address > b.address ? 1 : 0;
}

// ---------------------------------------------------------------------------
// Cursor encoding
// ---------------------------------------------------------------------------

export type FeedCursor = { sort: FeedSort; key: bigint; address: string };

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const KEY = /^\d{1,40}$/;

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): string {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
}

export function encodeCursor(cursor: FeedCursor): string {
  return toBase64Url(JSON.stringify({ v: 1, s: cursor.sort, k: cursor.key.toString(), a: cursor.address }));
}

/**
 * Reads a cursor from a request. Anything that is not exactly what `encodeCursor` writes is
 * rejected (`undefined`): a cursor is opaque to the browser and never trusted beyond its shape.
 */
export function decodeCursor(value: string): FeedCursor | undefined {
  if (value.length === 0 || value.length > 200 || !/^[A-Za-z0-9_-]+$/.test(value)) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(fromBase64Url(value));
  } catch {
    return undefined;
  }
  if (!parsed || typeof parsed !== "object") return undefined;
  const { v, s, k, a } = parsed as Record<string, unknown>;
  if (v !== 1) return undefined;
  if (typeof s !== "string" || !(FEED_SORTS as readonly string[]).includes(s)) return undefined;
  if (typeof k !== "string" || !KEY.test(k)) return undefined;
  if (typeof a !== "string" || !ADDRESS.test(a)) return undefined;
  return { sort: s as FeedSort, key: BigInt(k), address: a };
}

// ---------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------

/** Sorts the entries into the feed's total order. Does not modify the input. */
export function orderFeed<T extends FeedEntry>(entries: readonly T[], sort: FeedSort): T[] {
  return entries
    .map((entry) => ({ entry, position: { key: sortKey(entry, sort), address: entry.address } }))
    .sort((a, b) => comparePositions(sort, a.position, b.position))
    .map((item) => item.entry);
}

/**
 * One page of the feed: the entries strictly after `cursor` in the order of `sort`, at most
 * `limit` of them, and the cursor for the page after it (`null` at the end).
 */
export function paginateFeed<T extends FeedEntry>(
  entries: readonly T[],
  sort: FeedSort,
  cursor: FeedCursor | undefined,
  limit: number,
): { page: T[]; nextCursor: string | null } {
  if (cursor && cursor.sort !== sort) throw new Error("The cursor belongs to another order.");
  const ordered = orderFeed(entries, sort);
  let start = 0;
  if (cursor) {
    const after = { key: cursor.key, address: cursor.address };
    start = ordered.findIndex(
      (entry) =>
        comparePositions(sort, { key: sortKey(entry, sort), address: entry.address }, after) > 0,
    );
    if (start === -1) start = ordered.length;
  }
  const page = ordered.slice(start, start + limit);
  const last = page.at(-1);
  const more = start + page.length < ordered.length;
  return {
    page,
    nextCursor:
      more && last
        ? encodeCursor({ sort, key: sortKey(last, sort), address: last.address })
        : null,
  };
}
