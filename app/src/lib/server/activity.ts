import "server-only";

import type { Address } from "@solana/kit";

import type { ActivityDto, MoneyEntryDto, StoryAccess } from "@/lib/shared/types";

import { listPosts } from "./chain";
import { query } from "./db";
import { loadAuthors } from "./mappers";
import { walletMoneyEvents } from "./tx-events";

/**
 * "Your activity": what one wallet did, for the wallet itself. Every function takes the
 * session's wallet from its caller and filters by it; there is no parameter for another one.
 */

type Timestamp = string | Date;

function iso(value: Timestamp): string {
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

/** Titles and creators of posts by address, from the cached list of program accounts. */
async function postTitles(): Promise<Map<string, { title: string; creator: string }>> {
  const posts = await listPosts().catch(() => []);
  return new Map(
    posts.map((entry) => [
      entry.address as string,
      { title: entry.data.title, creator: entry.data.creator as string },
    ]),
  );
}

const LIST_LIMIT = 200;

export async function activityOf(wallet: Address): Promise<ActivityDto> {
  const [comments, likes, follows, stories, titles] = await Promise.all([
    query<{ id: string | number; post: string; body: string; created_at: Timestamp }>(
      `select id, post, body, created_at from comments where wallet = $1
       order by created_at desc limit ${LIST_LIMIT}`,
      [wallet],
    ),
    query<{ post: string; created_at: Timestamp }>(
      `select post, created_at from likes where wallet = $1 order by created_at desc limit ${LIST_LIMIT}`,
      [wallet],
    ),
    query<{ followee: string; created_at: Timestamp }>(
      `select followee, created_at from follows where follower = $1
       order by created_at desc limit ${LIST_LIMIT}`,
      [wallet],
    ),
    query<{
      id: string;
      kind: "image" | "video" | "text";
      access: StoryAccess;
      created_at: Timestamp;
      expires_at: Timestamp;
    }>(
      `select id, kind, access, created_at, expires_at from stories where creator = $1
       order by created_at desc limit ${LIST_LIMIT}`,
      [wallet],
    ),
    postTitles(),
  ]);
  const authors = await loadAuthors(follows.map((row) => row.followee));
  return {
    comments: comments.map((row) => ({
      id: String(row.id),
      post: row.post,
      postTitle: titles.get(row.post)?.title ?? null,
      body: row.body,
      createdAt: iso(row.created_at),
    })),
    likes: likes.map((row) => ({
      post: row.post,
      postTitle: titles.get(row.post)?.title ?? null,
      createdAt: iso(row.created_at),
    })),
    following: follows
      .filter((row) => authors.has(row.followee))
      .map((row) => ({ ...authors.get(row.followee)!, since: iso(row.created_at) })),
    stories: stories.map((row) => ({
      id: row.id,
      kind: row.kind,
      access: row.access,
      createdAt: iso(row.created_at),
      expiresAt: iso(row.expires_at),
    })),
  };
}

type PendingEntry = Omit<MoneyEntryDto, "counterparty"> & { counterpartyWallet: string | null };

/** Contributions, tips, refunds and claims of the wallet, newest first. */
export async function moneyHistoryOf(wallet: Address): Promise<MoneyEntryDto[]> {
  const [transactions, titles] = await Promise.all([walletMoneyEvents(wallet), postTitles()]);
  const entries: PendingEntry[] = [];
  for (const tx of transactions) {
    const base = { signature: tx.signature, blockTime: tx.blockTime };
    for (const event of tx.events) {
      if (event.kind === "contributed") {
        entries.push({
          ...base,
          kind: "contribution",
          amount: event.amount.toString(),
          post: event.post,
          postTitle: titles.get(event.post)?.title ?? null,
          counterpartyWallet: event.creator,
        });
      } else if (event.kind === "tipped") {
        entries.push({
          ...base,
          kind: "tip",
          amount: event.amount.toString(),
          post: null,
          postTitle: null,
          counterpartyWallet: event.creator,
        });
      } else if (event.kind === "refunded") {
        entries.push({
          ...base,
          kind: "refund",
          amount: (event.amount + event.bondShare).toString(),
          post: event.post,
          postTitle: titles.get(event.post)?.title ?? null,
          counterpartyWallet: titles.get(event.post)?.creator ?? null,
        });
      } else if (event.kind === "claimed") {
        entries.push({
          ...base,
          kind: "claim",
          amount: (event.amount + event.bondReturned).toString(),
          post: event.post,
          postTitle: titles.get(event.post)?.title ?? null,
          counterpartyWallet: null,
        });
      }
    }
  }
  const authors = await loadAuthors(
    entries.map((entry) => entry.counterpartyWallet).filter((value): value is string => Boolean(value)),
  );
  return entries.map(({ counterpartyWallet, ...entry }) => ({
    ...entry,
    counterparty: counterpartyWallet ? (authors.get(counterpartyWallet) ?? null) : null,
  }));
}
