import { useQuery } from "@tanstack/react-query";

import type { Dictionary } from "@/lib/i18n";
import type { PostDto } from "@/lib/shared/types";

import { api } from "./api";
import { formatSpan, formatUsd, handleOf } from "./format";

/**
 * Client-side helpers around posts: queries and the plain-language rules shown next to
 * every money action.
 */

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
