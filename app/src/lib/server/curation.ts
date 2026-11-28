import "server-only";

import type { Address } from "@solana/kit";

import { REPORT_REASONS, type ReportReason } from "@/lib/shared/curation";
import type { AuthorDto } from "@/lib/shared/types";

import { getConfig, listPosts } from "./chain";
import { query } from "./db";
import { loadAuthors } from "./mappers";

/**
 * What a signed-in person does to shape their own feed, from the "…" menu of a post: save it
 * for later, hide it, stop seeing a creator, or report it to the moderator. All off-chain and
 * all per wallet; nobody else's feed changes, and nobody is told.
 */

export async function setSaved(wallet: Address, post: string, saved: boolean): Promise<void> {
  if (saved) {
    await query("insert into saved_posts (wallet, post) values ($1, $2) on conflict do nothing", [wallet, post]);
  } else {
    await query("delete from saved_posts where wallet = $1 and post = $2", [wallet, post]);
  }
}

export async function setHidden(wallet: Address, post: string, hidden: boolean): Promise<void> {
  if (hidden) {
    await query("insert into hidden_posts (wallet, post) values ($1, $2) on conflict do nothing", [wallet, post]);
  } else {
    await query("delete from hidden_posts where wallet = $1 and post = $2", [wallet, post]);
  }
}

export async function setMuted(wallet: Address, creator: string, muted: boolean): Promise<void> {
  if (muted) {
    await query("insert into muted_creators (wallet, creator) values ($1, $2) on conflict do nothing", [
      wallet,
      creator,
    ]);
  } else {
    await query("delete from muted_creators where wallet = $1 and creator = $2", [wallet, creator]);
  }
}

/** Posts this wallet hid, and creators it muted: left out of its feed. */
export async function feedFiltersOf(
  wallet: string | undefined,
): Promise<{ hiddenPosts: Set<string>; mutedCreators: Set<string> }> {
  if (!wallet) return { hiddenPosts: new Set(), mutedCreators: new Set() };
  const [hidden, muted] = await Promise.all([
    query<{ post: string }>("select post from hidden_posts where wallet = $1", [wallet]),
    query<{ creator: string }>("select creator from muted_creators where wallet = $1", [wallet]),
  ]);
  return {
    hiddenPosts: new Set(hidden.map((row) => row.post)),
    mutedCreators: new Set(muted.map((row) => row.creator)),
  };
}

/** Which of these posts the wallet saved. */
export async function savedAmong(wallet: string, posts: string[]): Promise<Set<string>> {
  if (posts.length === 0) return new Set();
  const rows = await query<{ post: string }>(
    "select post from saved_posts where wallet = $1 and post in (select jsonb_array_elements_text($2::text::jsonb))",
    [wallet, JSON.stringify(posts)],
  );
  return new Set(rows.map((row) => row.post));
}

/** The wallet's saved posts, newest save first. */
export async function savedPosts(wallet: string): Promise<string[]> {
  const rows = await query<{ post: string }>(
    "select post from saved_posts where wallet = $1 order by created_at desc limit 200",
    [wallet],
  );
  return rows.map((row) => row.post);
}

/**
 * Files a report. One per reporter and post: reporting again replaces the reason, so a
 * report cannot be inflated by repeating it.
 */
export async function fileReport(
  reporter: Address,
  post: string,
  creator: string,
  reason: ReportReason,
  note: string | null,
): Promise<void> {
  await query(
    `insert into reports (reporter, post, creator, reason, note) values ($1, $2, $3, $4, $5)
     on conflict (reporter, post) do update set reason = excluded.reason, note = excluded.note, created_at = now()`,
    [reporter, post, creator, reason, note],
  );
}

/** Whether this wallet is the moderator: the admin written in the program's config. */
export async function isModerator(wallet: string | undefined): Promise<boolean> {
  if (!wallet) return false;
  const config = await getConfig().catch(() => undefined);
  return Boolean(config && (config.admin === wallet || config.arbiter === wallet));
}

export type ReportRow = {
  id: string;
  post: string;
  postTitle: string | null;
  reason: ReportReason;
  note: string | null;
  createdAt: string;
  reporter: AuthorDto;
  creator: AuthorDto;
};

/** Every report, newest first, for the moderator. */
export async function listReports(): Promise<ReportRow[]> {
  const [rows, posts] = await Promise.all([
    query<{
      id: string | number;
      reporter: string;
      post: string;
      creator: string;
      reason: string;
      note: string | null;
      created_at: string | Date;
    }>("select id, reporter, post, creator, reason, note, created_at from reports order by id desc limit 500"),
    listPosts().catch(() => []),
  ]);
  const titles = new Map(posts.map((entry) => [entry.address as string, entry.data.title]));
  const authors = await loadAuthors(rows.flatMap((row) => [row.reporter, row.creator]));
  return rows.map((row) => ({
    id: String(row.id),
    post: row.post,
    postTitle: titles.get(row.post) ?? null,
    reason: (REPORT_REASONS as readonly string[]).includes(row.reason) ? (row.reason as ReportReason) : "other",
    note: row.note,
    createdAt: new Date(row.created_at).toISOString(),
    reporter: authors.get(row.reporter)!,
    creator: authors.get(row.creator)!,
  }));
}
