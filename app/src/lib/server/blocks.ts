import "server-only";

import type { Address } from "@solana/kit";

import type { AuthorDto } from "@/lib/shared/types";

import { query, queryOne } from "./db";
import { loadAuthors } from "./mappers";

/**
 * Blocking. A wallet that blocked another:
 * - is not followed by it, cannot be followed by it, and does not follow it (blocking removes
 *   both follows);
 * - receives no comments from it on its posts;
 * - does not see its posts, comments and stories in the feed, under posts and in the story row,
 *   and gets no notifications about it.
 * The blocked wallet is not told. Everything here is off-chain: the chain has no notion of
 * blocking, so tips and contributions, which are transactions, cannot be refused.
 */

/** Wallets this wallet blocked. */
export async function blockedBy(wallet: string | undefined): Promise<Set<string>> {
  if (!wallet) return new Set();
  const rows = await query<{ blocked: string }>("select blocked from blocks where blocker = $1", [wallet]);
  return new Set(rows.map((row) => row.blocked));
}

/** Whether either of the two blocked the other. */
export async function eitherBlocked(a: string, b: string): Promise<boolean> {
  const row = await queryOne(
    "select 1 as yes from blocks where (blocker = $1 and blocked = $2) or (blocker = $2 and blocked = $1)",
    [a, b],
  );
  return Boolean(row);
}

export async function hasBlocked(blocker: string, blocked: string): Promise<boolean> {
  const row = await queryOne("select 1 as yes from blocks where blocker = $1 and blocked = $2", [
    blocker,
    blocked,
  ]);
  return Boolean(row);
}

/** Blocks or unblocks. Blocking also ends the follows between the two, both ways. */
export async function setBlock(blocker: Address, blocked: Address, block: boolean): Promise<void> {
  if (!block) {
    await query("delete from blocks where blocker = $1 and blocked = $2", [blocker, blocked]);
    return;
  }
  await query(
    "insert into blocks (blocker, blocked) values ($1, $2) on conflict do nothing",
    [blocker, blocked],
  );
  await query(
    "delete from follows where (follower = $1 and followee = $2) or (follower = $2 and followee = $1)",
    [blocker, blocked],
  );
}

/** The wallets this wallet blocked, as people, newest first. */
export async function listBlocked(blocker: Address): Promise<(AuthorDto & { since: string })[]> {
  const rows = await query<{ blocked: string; created_at: string | Date }>(
    "select blocked, created_at from blocks where blocker = $1 order by created_at desc",
    [blocker],
  );
  const authors = await loadAuthors(rows.map((row) => row.blocked));
  return rows
    .filter((row) => authors.has(row.blocked))
    .map((row) => ({
      ...authors.get(row.blocked)!,
      since: new Date(row.created_at).toISOString(),
    }));
}
