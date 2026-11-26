import "server-only";

import { type Address, isAddress } from "@solana/kit";

import {
  type Auction,
  AuctionMode,
  FundingMode,
  type Post,
  PostKind,
  PostStatus,
  type Profile,
} from "@/generated/vouch";
import { toHex } from "@/lib/shared/content";
import type {
  AuctionDto,
  AuctionModeName,
  AuthorDto,
  FundingModeName,
  MediaRef,
  PostContent,
  PostDto,
  PostKindName,
  PostStatusName,
} from "@/lib/shared/types";
import { effectiveState } from "@/lib/solana/status";

import { listProfiles } from "./chain";
import { query } from "./db";
import { publicUrl } from "./storage";

const DEFAULT_ADDRESS = "11111111111111111111111111111111";

export const KIND_NAMES: Record<PostKind, PostKindName> = {
  [PostKind.Ask]: "ask",
  [PostKind.Promise]: "promise",
  [PostKind.Auction]: "auction",
};

export const STATUS_NAMES: Record<PostStatus, PostStatusName> = {
  [PostStatus.Active]: "active",
  [PostStatus.Delivering]: "delivering",
  [PostStatus.InReview]: "inReview",
  [PostStatus.Disputed]: "disputed",
  [PostStatus.Spinning]: "spinning",
  [PostStatus.Succeeded]: "succeeded",
  [PostStatus.Paid]: "paid",
  [PostStatus.Failed]: "failed",
  [PostStatus.Cancelled]: "cancelled",
};

export const FUNDING_NAMES: Record<FundingMode, FundingModeName> = {
  [FundingMode.KeepWhatYouRaise]: "keepWhatYouRaise",
  [FundingMode.AllOrNothing]: "allOrNothing",
};

export const AUCTION_MODE_NAMES: Record<AuctionMode, AuctionModeName> = {
  [AuctionMode.WheelElimination]: "wheelElimination",
  [AuctionMode.WheelInstant]: "wheelInstant",
  [AuctionMode.TopWins]: "topWins",
};

// ---------------------------------------------------------------------------
// Authors
// ---------------------------------------------------------------------------

type ProfileRow = {
  wallet: string;
  username: string | null;
  display_name: string | null;
  bio: string | null;
  avatar_key: string | null;
  links: unknown;
};

export async function loadProfileRows(wallets: string[]): Promise<Map<string, ProfileRow>> {
  const unique = [...new Set(wallets)].filter((wallet) => isAddress(wallet));
  if (unique.length === 0) return new Map();
  const placeholders = unique.map((_, i) => `$${i + 1}`).join(", ");
  const rows = await query<ProfileRow>(
    `select wallet, username, display_name, bio, avatar_key, links from profiles where wallet in (${placeholders})`,
    unique,
  );
  return new Map(rows.map((row) => [row.wallet, row]));
}

export function toAuthor(
  wallet: string,
  chainProfile: Profile | undefined,
  row: ProfileRow | undefined,
): AuthorDto {
  return {
    wallet,
    // The username is an on-chain fact; the database copy is only a fallback while the
    // chain list is cached.
    username: chainProfile?.username ?? row?.username ?? null,
    displayName: row?.display_name ?? null,
    avatarUrl: row?.avatar_key ? publicUrl(row.avatar_key) : null,
  };
}

/** Display identity for a set of wallets. */
export async function loadAuthors(wallets: string[]): Promise<Map<string, AuthorDto>> {
  const [chainProfiles, rows] = await Promise.all([listProfiles(), loadProfileRows(wallets)]);
  const authors = new Map<string, AuthorDto>();
  for (const wallet of new Set(wallets)) {
    authors.set(wallet, toAuthor(wallet, chainProfiles.get(wallet), rows.get(wallet)));
  }
  return authors;
}

// ---------------------------------------------------------------------------
// Post content and counters
// ---------------------------------------------------------------------------

type StoredContent = {
  description?: string;
  media?: { key: string; kind: "image" | "video"; width?: number; height?: number }[];
};

export function hydrateContent(stored: StoredContent): PostContent {
  return {
    description: stored.description ?? "",
    media: (stored.media ?? []).map(
      (item): MediaRef => ({
        key: item.key,
        kind: item.kind,
        url: publicUrl(item.key),
        width: item.width,
        height: item.height,
      }),
    ),
  };
}

export async function loadContents(hashes: string[]): Promise<Map<string, PostContent>> {
  const unique = [...new Set(hashes)];
  if (unique.length === 0) return new Map();
  const placeholders = unique.map((_, i) => `$${i + 1}`).join(", ");
  const rows = await query<{ content_hash: string; content: StoredContent | string }>(
    `select content_hash, content from post_content where content_hash in (${placeholders})`,
    unique,
  );
  return new Map(
    rows.map((row) => [
      row.content_hash,
      hydrateContent(
        typeof row.content === "string" ? (JSON.parse(row.content) as StoredContent) : row.content,
      ),
    ]),
  );
}

export async function loadCounts(
  table: "likes" | "comments",
  posts: string[],
): Promise<Map<string, number>> {
  if (posts.length === 0) return new Map();
  const placeholders = posts.map((_, i) => `$${i + 1}`).join(", ");
  const rows = await query<{ post: string; total: number | string }>(
    `select post, count(*) as total from ${table} where post in (${placeholders}) group by post`,
    posts,
  );
  return new Map(rows.map((row) => [row.post, Number(row.total)]));
}

// ---------------------------------------------------------------------------
// Post -> DTO
// ---------------------------------------------------------------------------

function auctionToDto(auction: Auction): AuctionDto {
  return {
    mode: AUCTION_MODE_NAMES[auction.mode],
    allowViewerOptions: auction.allowViewerOptions,
    minContribution: auction.minContribution.toString(),
    newOptionMin: auction.newOptionMin.toString(),
    options: auction.options.map((option) => ({
      label: option.label,
      amount: option.amount.toString(),
      backers: option.backers,
    })),
    settledTs: Number(auction.settledTs),
    randomness: toHex(auction.randomness),
    winnerIndex: auction.winnerIndex,
    eliminationOrder: Array.from(auction.eliminationOrder),
  };
}

export function toPostDto(
  address: Address | string,
  post: Post,
  extras: {
    auction?: Auction;
    content?: PostContent;
    author: AuthorDto;
    likes?: number;
    comments?: number;
    now: number;
  },
): PostDto {
  const state = effectiveState(post, extras.now);
  return {
    address,
    creator: post.creator,
    id: post.id.toString(),
    kind: KIND_NAMES[post.kind],
    status: STATUS_NAMES[state.status],
    storedStatus: STATUS_NAMES[post.status],
    fundingMode: FUNDING_NAMES[post.fundingMode],
    goalAmount: post.goalAmount.toString(),
    raisedAmount: post.raisedAmount.toString(),
    claimedAmount: post.claimedAmount.toString(),
    refundedAmount: post.refundedAmount.toString(),
    supporterCount: post.supporterCount,
    createdTs: Number(post.createdTs),
    deadlineTs: Number(post.deadlineTs),
    title: post.title,
    contentHash: toHex(post.contentHash),
    bondAmount: post.bondAmount.toString(),
    deliverByTs: Number(post.deliverByTs),
    reviewSecs: Number(post.reviewSecs),
    reviewDeadlineTs: Number(post.reviewDeadlineTs),
    proofHash: toHex(post.proofHash),
    proofTs: Number(post.proofTs),
    approveAmount: post.approveAmount.toString(),
    disputedBy: post.disputedBy === DEFAULT_ADDRESS ? null : post.disputedBy,
    disputeTs: Number(post.disputeTs),
    bondSlashed: state.bondSlashed,
    bondReturned: post.bondReturned,
    spinRequestedTs: Number(post.spinRequestedTs),
    lastSpinTs: Number(post.lastSpinTs),
    auction: extras.auction ? auctionToDto(extras.auction) : undefined,
    content: extras.content,
    author: extras.author,
    likes: extras.likes ?? 0,
    comments: extras.comments ?? 0,
  };
}
