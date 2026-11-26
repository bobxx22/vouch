import "server-only";

import type { Address } from "@solana/kit";

import { PostKind } from "@/generated/vouch";
import { toHex } from "@/lib/shared/content";
import type { PostDto, PostKindName, SupporterDto } from "@/lib/shared/types";

import { getPost, listAuctions, listContributions, listPosts } from "./chain";
import { query } from "./db";
import { loadAuthors, loadContents, loadCounts, toPostDto } from "./mappers";

export type FeedSort = "new" | "ending" | "funded" | "raised";

export type FeedOptions = {
  kind?: PostKindName;
  sort?: FeedSort;
  /** Only posts by these creators (profile grid, "following" tab). */
  creators?: string[];
  /** Include finished posts (profiles show everything; the feed only shows what can be backed). */
  includeClosed?: boolean;
  limit?: number;
};

const KIND_FILTER: Record<PostKindName, PostKind> = {
  ask: PostKind.Ask,
  promise: PostKind.Promise,
  auction: PostKind.Auction,
};

function fundedRatio(post: PostDto): number {
  const goal = Number(post.goalAmount);
  return goal > 0 ? Number(post.raisedAmount) / goal : 0;
}

/** Posts read from the chain, joined with their off-chain content and authors. */
export async function getFeed(options: FeedOptions = {}): Promise<PostDto[]> {
  const now = Math.floor(Date.now() / 1000);
  const [posts, auctions] = await Promise.all([listPosts(), listAuctions()]);

  let selected = posts;
  if (options.kind) {
    const kind = KIND_FILTER[options.kind];
    selected = selected.filter((entry) => entry.data.kind === kind);
  }
  if (options.creators) {
    const creators = new Set(options.creators);
    selected = selected.filter((entry) => creators.has(entry.data.creator));
  }

  const addresses = selected.map((entry) => entry.address as string);
  const [authors, contents, likes, comments] = await Promise.all([
    loadAuthors(selected.map((entry) => entry.data.creator)),
    loadContents(selected.map((entry) => toHex(entry.data.contentHash))),
    loadCounts("likes", addresses),
    loadCounts("comments", addresses),
  ]);

  let feed = selected.map((entry) =>
    toPostDto(entry.address, entry.data, {
      auction: auctions.get(entry.address),
      content: contents.get(toHex(entry.data.contentHash)),
      author: authors.get(entry.data.creator)!,
      likes: likes.get(entry.address),
      comments: comments.get(entry.address),
      now,
    }),
  );

  if (!options.includeClosed) {
    // The deck is for posts that can be backed right now. Posts that are funded and in
    // progress (delivering, in review, waiting for the wheel) stay on the creator's profile,
    // where "Support" would not be a dead end.
    feed = feed.filter((post) => post.status === "active" && post.deadlineTs > now);
  }

  switch (options.sort ?? "new") {
    case "ending":
      feed.sort((a, b) => a.deadlineTs - b.deadlineTs);
      break;
    case "funded":
      feed.sort((a, b) => fundedRatio(b) - fundedRatio(a));
      break;
    case "raised":
      feed.sort((a, b) => Number(BigInt(b.raisedAmount) - BigInt(a.raisedAmount)));
      break;
    default:
      feed.sort((a, b) => b.createdTs - a.createdTs);
  }

  return options.limit ? feed.slice(0, options.limit) : feed;
}

export async function getPostDto(address: Address): Promise<PostDto | undefined> {
  const entry = await getPost(address);
  if (!entry) return undefined;
  const hash = toHex(entry.post.contentHash);
  const [authors, contents, likes, comments] = await Promise.all([
    loadAuthors([entry.post.creator]),
    loadContents([hash]),
    loadCounts("likes", [address]),
    loadCounts("comments", [address]),
  ]);
  return toPostDto(address, entry.post, {
    auction: entry.auction,
    content: contents.get(hash),
    author: authors.get(entry.post.creator)!,
    likes: likes.get(address),
    comments: comments.get(address),
    now: Math.floor(Date.now() / 1000),
  });
}

/** Current contributors of a post, largest first. */
export async function getPostSupporters(post: Address): Promise<SupporterDto[]> {
  const contributions = await listContributions(post);
  const authors = await loadAuthors(contributions.map((entry) => entry.data.supporter));
  return contributions
    .map((entry) => ({
      wallet: entry.data.supporter as string,
      amount: entry.data.amount.toString(),
      author: authors.get(entry.data.supporter)!,
    }))
    .sort((a, b) => Number(BigInt(b.amount) - BigInt(a.amount)));
}

/**
 * Stores a post's off-chain content under its hash. The hash is computed by the server from
 * the canonical encoding, so content can never be filed under a hash it does not match.
 */
export async function saveContent(
  creator: string,
  contentHash: string,
  content: unknown,
): Promise<void> {
  await query(
    `insert into post_content (content_hash, creator, content) values ($1, $2, $3::jsonb)
     on conflict (content_hash) do nothing`,
    [contentHash, creator, JSON.stringify(content)],
  );
}
