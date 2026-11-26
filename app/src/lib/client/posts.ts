import { useQuery } from "@tanstack/react-query";

import type { PostDto, PostStatusName } from "@/lib/shared/types";

import { api } from "./api";
import { formatUsd, handleOf } from "./format";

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

export const KIND_LABEL: Record<PostDto["kind"], string> = {
  ask: "Ask",
  promise: "Promise",
  auction: "Auction",
};

export const STATUS_LABEL: Record<PostStatusName, string> = {
  active: "Open",
  delivering: "In progress",
  inReview: "In review",
  disputed: "Disputed",
  spinning: "Spinning",
  succeeded: "Funded",
  paid: "Paid out",
  failed: "Refunding",
  cancelled: "Cancelled",
};

/** Status label that reads right for the kind of post ("Settled" for a finished auction, …). */
export function statusLabel(post: PostDto): string {
  if (post.kind === "auction") {
    if (post.status === "succeeded") return "Wheel settled";
    if (post.status === "active" && isPastDeadline(post)) return "Awaiting spin";
  }
  if (post.kind === "promise") {
    if (post.status === "succeeded") return "Approved";
    if (post.status === "failed") return post.bondSlashed ? "Broken" : "Not funded";
    if (post.status === "active") return "Funding";
    if (post.status === "delivering") return "Delivering";
  }
  if (post.kind === "ask" && post.status === "failed") return "Goal missed";
  return STATUS_LABEL[post.status];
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
 * One or two sentences that tell a supporter exactly what happens to their money.
 * Shown before every contribution, so there are no surprises after signing.
 */
export function escrowRule(post: PostDto): string {
  const creator = handleOf(post.author);
  switch (post.kind) {
    case "ask":
      return post.fundingMode === "allOrNothing"
        ? `Your USDC is locked in escrow. If the goal of ${formatUsd(post.goalAmount)} is not reached by the deadline, you take all of it back yourself.`
        : `Your USDC goes into the post's escrow and ${creator} can claim it at any time. This kind of ask does not refund.`;
    case "promise":
      return `Your USDC stays in escrow until ${creator} proves the work and supporters accept it. If the promise breaks, you get all of it back plus a share of the ${formatUsd(post.bondAmount)} bond.`;
    case "auction":
      return `This is a paid vote, not a bet: your USDC adds weight to the option you pick, and all of it goes to ${creator} when the wheel stops. Backers win nothing. If the auction is cancelled you get a refund.`;
  }
}
