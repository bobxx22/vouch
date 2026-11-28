"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * Puts the reader back where they were when they return to the feed from a post.
 *
 * While the list scrolls, the card at the top of the screen and its distance from the top are
 * remembered for this browser tab (an anchor, not a pixel offset: cards above it can change
 * height when their numbers update). When the feed shows again with the same filters, it
 * scrolls that card back to the same spot, loading further pages first if the card is not
 * among the loaded ones yet (a reload, or pages dropped from memory).
 */

const STORAGE_KEY = "vouch.feed.position";
/** A position older than this is a different visit; the feed then starts at the top. */
const MAX_AGE_MS = 30 * 60_000;
/** Pages to load in search of the remembered card before giving up. */
const MAX_EXTRA_PAGES = 6;
/** The sticky top bar: a card counts as "at the top" once its bottom is below it. */
const TOP_BAR = 64;

type Saved = { key: string; anchor: string; offset: number; at: number };

/**
 * Whether the feed is being shown again by moving through history (the back button, or a
 * reload) rather than by following a link. Only then is the old position taken up: a click on
 * "Feed" in the navigation starts at the top, as a new visit would.
 */
let traversalAt: number | null = null;
/** A traversal is taken up by the feed that shows within this time, or not at all. */
const TRAVERSAL_WINDOW_MS = 20_000;
if (typeof window !== "undefined") {
  const entry = performance.getEntriesByType("navigation")[0] as
    | PerformanceNavigationTiming
    | undefined;
  if (entry?.type === "reload" || entry?.type === "back_forward") traversalAt = 0;
  window.addEventListener("popstate", () => {
    traversalAt = performance.now();
  });
}

function isTraversal(): boolean {
  return traversalAt !== null && performance.now() - traversalAt < TRAVERSAL_WINDOW_MS;
}

/** The traversal was answered (restored, or nothing to restore): the next showing is fresh. */
function consumeTraversal(): void {
  traversalAt = null;
}

function read(): Saved | undefined {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    const value = raw ? (JSON.parse(raw) as Saved) : undefined;
    return value && typeof value.anchor === "string" && typeof value.offset === "number" ? value : undefined;
  } catch {
    return undefined;
  }
}

function write(value: Saved): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Without session storage the feed simply starts at the top.
  }
}

function anchorElement(list: HTMLElement, address: string): HTMLElement | null {
  return list.querySelector<HTMLElement>(`[data-post="${CSS.escape(address)}"]`);
}

export function useFeedPosition({
  key,
  list,
  addresses,
  ready,
  hasNextPage,
  fetchNextPage,
}: {
  /** The filters and view the position belongs to. */
  key: string;
  list: React.RefObject<HTMLElement | null>;
  addresses: string[];
  /** The first page is on screen. */
  ready: boolean;
  hasNextPage: boolean;
  fetchNextPage: () => void;
}): void {
  const pending = useRef<Saved | null>(null);
  const extraPages = useRef(0);

  // Remember the card at the top while the list is the visible page.
  useEffect(() => {
    let frame = 0;
    const save = () => {
      frame = 0;
      const element = list.current;
      // A hidden feed (another page is shown over it) must not overwrite what it remembered.
      if (!element || element.offsetParent === null || pending.current) return;
      for (const card of element.querySelectorAll<HTMLElement>("[data-post]")) {
        const rect = card.getBoundingClientRect();
        if (rect.bottom > TOP_BAR) {
          write({ key, anchor: card.dataset.post!, offset: rect.top, at: Date.now() });
          return;
        }
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(save);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [key, list]);

  // Coming back: take up the remembered position once per showing of the feed.
  // The flag is not consumed here: development renders mount every effect twice, and the
  // second mount must still see it. It is consumed once the position is restored or given up.
  useLayoutEffect(() => {
    const saved = isTraversal() ? read() : undefined;
    pending.current =
      saved && saved.key === key && Date.now() - saved.at < MAX_AGE_MS && window.scrollY < 8
        ? saved
        : null;
    if (!pending.current) consumeTraversal();
    extraPages.current = 0;
    return () => {
      pending.current = null;
    };
  }, [key]);

  useLayoutEffect(() => {
    const target = pending.current;
    const element = list.current;
    if (!target || !element || !ready) return;
    const card = anchorElement(element, target.anchor);
    if (card) {
      pending.current = null;
      consumeTraversal();
      window.scrollTo({ top: window.scrollY + card.getBoundingClientRect().top - target.offset });
      return;
    }
    if (addresses.includes(target.anchor)) return;
    if (hasNextPage && extraPages.current < MAX_EXTRA_PAGES) {
      extraPages.current += 1;
      fetchNextPage();
    } else {
      // The card is gone (closed, or filtered out): stay at the top.
      pending.current = null;
      consumeTraversal();
    }
  }, [addresses, ready, hasNextPage, fetchNextPage, list]);
}
