import "server-only";

import type { Address } from "@solana/kit";

import { type Post, PostKind, PostStatus } from "@/generated/vouch";
import { toHex } from "@/lib/shared/content";
import { type FeedCursor, type FeedEntry, type FeedSort, paginateFeed } from "@/lib/shared/feed";
import { containsPattern, normalizeSearch } from "@/lib/shared/search";
import type { PostDto, PostKindName, SupporterDto } from "@/lib/shared/types";
import { effectiveState } from "@/lib/solana/status";

import { getPost, type Keyed, listAuctions, listContributions, listPosts } from "./chain";
import { savedAmong } from "./curation";
import { query } from "./db";
import { loadAuthors, loadContents, loadCounts, toPostDto } from "./mappers";

export type { FeedSort } from "@/lib/shared/feed";

export type FeedOptions = {
  kind?: PostKindName;
  sort?: FeedSort;
  /** Only posts by these creators (profile grid, "following" tab). */
  creators?: string[];
  /** Include finished posts (profiles show everything; the feed only shows what can be backed). */
  includeClosed?: boolean;
  /**
   * Narrows the posts before they are ordered and cut into pages (search). Receives the
   * chain entries that passed the other filters and returns the addresses to keep.
   */
  match?: (entries: Keyed<Post>[]) => Promise<Set<string>>;
  /** Page size; without it every matching post is returned in one go. */
  limit?: number;
  /** Where the previous page ended. */
  cursor?: FeedCursor;
  /** The signed-in wallet: each post then says whether this wallet liked it. */
  viewer?: string;
  /** Creators whose posts are left out (closed accounts, people the viewer blocked or muted). */
  hideCreators?: Set<string>;
  /** Posts left out (the ones the viewer hid). */
  hidePosts?: Set<string>;
};

const KIND_FILTER: Record<PostKindName, PostKind> = {
  ask: PostKind.Ask,
  promise: PostKind.Promise,
  auction: PostKind.Auction,
};

type Candidate = FeedEntry & { source: Keyed<Post> };

/**
 * Posts read from the chain, filtered, ordered and cut into one page, then joined with their
 * off-chain content and authors. Only the posts of the page are joined, so a long feed costs
 * the database the same as a short one.
 */
export async function getFeedPage(
  options: FeedOptions = {},
): Promise<{ posts: PostDto[]; nextCursor: string | null }> {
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
  if (options.hideCreators?.size) {
    const hidden = options.hideCreators;
    selected = selected.filter((entry) => !hidden.has(entry.data.creator));
  }
  if (options.hidePosts?.size) {
    const hidden = options.hidePosts;
    selected = selected.filter((entry) => !hidden.has(entry.address));
  }
  if (!options.includeClosed) {
    // The feed is for posts that can be backed right now. Posts that are funded and in
    // progress (delivering, in review, waiting for the wheel) stay on the creator's profile,
    // where "Support" would not be a dead end.
    selected = selected.filter(
      (entry) =>
        effectiveState(entry.data, now).status === PostStatus.Active &&
        Number(entry.data.deadlineTs) > now,
    );
  }
  if (options.match) {
    const keep = await options.match(selected);
    selected = selected.filter((entry) => keep.has(entry.address));
  }

  const candidates: Candidate[] = selected.map((entry) => ({
    address: entry.address,
    createdTs: Number(entry.data.createdTs),
    deadlineTs: Number(entry.data.deadlineTs),
    raised: entry.data.raisedAmount,
    goal: entry.data.goalAmount,
    source: entry,
  }));
  const { page, nextCursor } = paginateFeed(
    candidates,
    options.sort ?? "new",
    options.cursor,
    options.limit ?? Number.MAX_SAFE_INTEGER,
  );

  const chosen = page.map((candidate) => candidate.source);
  const addresses = chosen.map((entry) => entry.address as string);
  const [authors, contents, likes, comments, liked, saved] = await Promise.all([
    loadAuthors(chosen.map((entry) => entry.data.creator)),
    loadContents(chosen.map((entry) => toHex(entry.data.contentHash))),
    loadCounts("likes", addresses),
    loadCounts("comments", addresses),
    options.viewer ? loadLiked(options.viewer, addresses) : Promise.resolve(undefined),
    options.viewer ? savedAmong(options.viewer, addresses) : Promise.resolve(undefined),
  ]);

  return {
    posts: chosen.map((entry) => ({
      ...toPostDto(entry.address, entry.data, {
        auction: auctions.get(entry.address),
        content: contents.get(toHex(entry.data.contentHash)),
        author: authors.get(entry.data.creator)!,
        likes: likes.get(entry.address),
        comments: comments.get(entry.address),
        now,
      }),
      ...(liked ? { liked: liked.has(entry.address) } : {}),
      ...(saved ? { saved: saved.has(entry.address) } : {}),
    })),
    nextCursor,
  };
}

/** Every post that matches, in order, without paging (profiles, a wallet's contributions). */
export async function getFeed(options: Omit<FeedOptions, "limit" | "cursor"> = {}): Promise<PostDto[]> {
  return (await getFeedPage(options)).posts;
}

/** Which of these posts the wallet liked. */
async function loadLiked(wallet: string, posts: string[]): Promise<Set<string>> {
  if (posts.length === 0) return new Set();
  const placeholders = posts.map((_, i) => `$${i + 2}`).join(", ");
  const rows = await query<{ post: string }>(
    `select post from likes where wallet = $1 and post in (${placeholders})`,
    [wallet, ...posts],
  );
  return new Set(rows.map((row) => row.post));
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
  const description = (content as { description?: unknown } | null)?.description;
  await query(
    `insert into post_content (content_hash, creator, content, search_text) values ($1, $2, $3::text::jsonb, $4)
     on conflict (content_hash) do nothing`,
    [contentHash, creator, JSON.stringify(content), normalizeSearch(String(description ?? ""))],
  );
}

/**
 * Narrows feed entries to the posts whose title (on-chain) or description (off-chain) contains
 * the query. Titles are compared in memory, descriptions with one parameterised LIKE on the
 * folded copy, with the pattern's own characters escaped.
 */
export function matchPosts(search: string): NonNullable<FeedOptions["match"]> {
  const needle = normalizeSearch(search);
  return async (entries) => {
    const keep = new Set<string>();
    const rest: Keyed<Post>[] = [];
    for (const entry of entries) {
      if (normalizeSearch(entry.data.title).includes(needle)) keep.add(entry.address);
      else rest.push(entry);
    }
    if (rest.length > 0) {
      const hashes = [...new Set(rest.map((entry) => toHex(entry.data.contentHash)))];
      const placeholders = hashes.map((_, i) => `$${i + 2}`).join(", ");
      const rows = await query<{ content_hash: string }>(
        `select content_hash from post_content
         where search_text like $1 escape '\\' and content_hash in (${placeholders})`,
        [containsPattern(search), ...hashes],
      );
      const found = new Set(rows.map((row) => row.content_hash));
      for (const entry of rest) {
        if (found.has(toHex(entry.data.contentHash))) keep.add(entry.address);
      }
    }
    return keep;
  };
}
