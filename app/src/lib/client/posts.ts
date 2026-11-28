import {
  type InfiniteData,
  type QueryClient,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import { useMemo } from "react";

import type { Dictionary } from "@/lib/i18n";
import type { FeedPageDto, PostDto } from "@/lib/shared/types";

import { api } from "./api";
import { formatSpan, formatUsd, handleOf } from "./format";

/**
 * Client-side helpers around posts: queries and the plain-language rules shown next to
 * every money action.
 */

/** Every post of one creator at once: the profile grid and the story editor's post picker. */
export function useFeed(
  params: { tab?: string; kind?: string; sort?: string; creator?: string },
  enabled = true,
) {
  return useQuery({
    queryKey: ["feed", params],
    queryFn: () => api.feed(params),
    enabled,
    refetchInterval: 15_000,
    select: (data) => data.posts,
  });
}

/** Posts per page of the feed. Two screens of cards on a phone, so the next page is early. */
export const FEED_PAGE_SIZE = 8;

export type FeedParams = { tab?: string; kind?: string; sort?: string; q?: string };

/**
 * The feed as pages (cursor pagination). Keyed by the signed-in wallet as well, because the
 * server says per post whether that wallet liked it. Kept in memory for a while after the
 * feed is left, so coming back from a post finds the same pages in the same place.
 */
export function useFeedPages(params: FeedParams, viewer: string | null, enabled = true) {
  const query = useInfiniteQuery({
    queryKey: ["feed", "pages", params, viewer],
    queryFn: ({ pageParam }) => api.feed({ ...params, cursor: pageParam, limit: FEED_PAGE_SIZE }),
    initialPageParam: null as string | null,
    getNextPageParam: (last: FeedPageDto) => last.nextCursor,
    enabled,
    refetchInterval: 30_000,
    gcTime: 30 * 60_000,
  });
  const posts = useMemo(() => flattenFeed(query.data), [query.data]);
  return { ...query, posts };
}

/**
 * The pages as one list. A post whose sort key moved while money came in can show up on two
 * pages; the first occurrence wins, so a card never appears twice.
 */
export function flattenFeed(data: InfiniteData<FeedPageDto> | undefined): PostDto[] {
  if (!data) return [];
  const seen = new Set<string>();
  const posts: PostDto[] = [];
  for (const page of data.pages) {
    for (const post of page.posts) {
      if (seen.has(post.address)) continue;
      seen.add(post.address);
      posts.push(post);
    }
  }
  return posts;
}

/**
 * Applies a change to one post wherever a feed list holds it, paged or not (an optimistic
 * like, for example). Returns a function that puts the previous data back.
 */
export function updatePostInFeeds(
  queryClient: QueryClient,
  address: string,
  update: (post: PostDto) => PostDto,
): () => void {
  const snapshot = queryClient.getQueriesData({ queryKey: ["feed"] });
  const patchPage = (page: FeedPageDto | { posts: PostDto[] }) => ({
    ...page,
    posts: page.posts.map((post) => (post.address === address ? update(post) : post)),
  });
  queryClient.setQueriesData({ queryKey: ["feed"] }, (data: unknown) => {
    if (!data || typeof data !== "object") return data;
    if ("pages" in data) {
      const paged = data as InfiniteData<FeedPageDto>;
      return { ...paged, pages: paged.pages.map(patchPage) };
    }
    if ("posts" in data) return patchPage(data as { posts: PostDto[] });
    return data;
  });
  return () => snapshot.forEach(([key, value]) => queryClient.setQueryData(key, value));
}

export function usePost(address: string | undefined, viewer?: string) {
  return useQuery({
    queryKey: ["post", address, viewer ?? null],
    queryFn: () => api.post(address!, viewer),
    enabled: Boolean(address),
    // Poll faster while a wheel is waiting for the oracle: the result lands within seconds.
    refetchInterval: (query) => (query.state.data?.post.status === "spinning" ? 1_200 : 5_000),
  });
}

/** The program's config (arbiter, pause flag). Changes rarely. */
export function useConfig() {
  return useQuery({
    queryKey: ["config"],
    queryFn: api.config,
    staleTime: 60_000,
    select: (data) => data.config,
  });
}

export function useSupporters(address: string | undefined) {
  return useQuery({
    queryKey: ["supporters", address],
    queryFn: () => api.supporters(address!),
    enabled: Boolean(address),
    refetchInterval: 10_000,
    select: (data) => data.supporters,
  });
}

/** What a wallet has in escrow, and optionally its lifetime support of one creator. */
export function useSupport(wallet: string | undefined, creator?: string) {
  return useQuery({
    queryKey: ["support", wallet, creator ?? null],
    queryFn: () => api.support(wallet!, creator),
    enabled: Boolean(wallet),
    refetchInterval: 15_000,
  });
}

/** Status label that reads right for the kind of post ("Wheel settled" for an auction, …). */
export function statusLabel(t: Dictionary, post: PostDto): string {
  const labels = t.post.status;
  if (post.kind === "auction") {
    if (post.status === "succeeded") return labels.wheelSettled;
    if (post.status === "active" && isPastDeadline(post)) return labels.awaitingSpin;
  }
  if (post.kind === "promise") {
    if (post.status === "succeeded") return labels.approved;
    if (post.status === "failed") return post.bondSlashed ? labels.broken : labels.notFunded;
    if (post.status === "active") return labels.funding;
    if (post.status === "delivering") return labels.deliveringPromise;
  }
  if (post.kind === "ask" && post.status === "failed") return labels.goalMissed;
  return labels[post.status];
}

export function isPastDeadline(post: PostDto, now = Math.floor(Date.now() / 1000)): boolean {
  return now >= post.deadlineTs;
}

export function acceptsMoney(post: PostDto, now = Math.floor(Date.now() / 1000)): boolean {
  return post.status === "active" && now < post.deadlineTs;
}

export function isRefundable(post: PostDto): boolean {
  return post.status === "failed" || post.status === "cancelled";
}

/** Total currently backing an auction's options. */
export function auctionPot(post: PostDto): bigint {
  return (post.auction?.options ?? []).reduce((sum, option) => sum + BigInt(option.amount), 0n);
}

/**
 * One or two sentences that tell a supporter exactly what happens to their money, in the
 * language on screen. The English wording is the same as `escrowRule` in `lib/shared/rules`,
 * which the Blink endpoints use (a test keeps the two in step).
 */
export function moneyRule(t: Dictionary, post: PostDto): string {
  const creator = handleOf({ username: post.author.username, wallet: post.creator });
  switch (post.kind) {
    case "ask":
      return post.fundingMode === "allOrNothing"
        ? t.rules.askAllOrNothing(formatUsd(post.goalAmount))
        : t.rules.askKeep(creator);
    case "promise":
      return t.rules.promise(creator, formatSpan(post.reviewSecs), formatUsd(post.bondAmount));
    case "auction":
      return t.rules.auction(creator);
  }
}
