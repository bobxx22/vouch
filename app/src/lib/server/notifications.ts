import "server-only";

import type { Address } from "@solana/kit";

import {
  isNotificationKind,
  type NotificationDto,
  type NotificationEvent,
  type NotificationKind,
} from "@/lib/shared/notifications";
import type { PostDto, StoryAccess } from "@/lib/shared/types";

import { CHANNELS, type RealtimeHint } from "@/lib/shared/realtime";

import { getPost, listContributions, listPosts } from "./chain";
import { query } from "./db";
import { loadAuthors } from "./mappers";
import { broadcast } from "./realtime";
import { transactionEvents } from "./tx-events";

/**
 * Notifications: a row per recipient and event, in the database.
 *
 * Off-chain events (a comment, a follow, a story) are written by the routes that make them.
 * Money and on-chain progress (a contribution, a tip, a proof, a vote, a dispute, a ruling, a
 * spin) are written from a confirmed transaction: the browser reports the signature of a
 * transaction it sent, and the server reads that transaction from the chain and decodes the
 * program's own events (see `tx-events.ts`). Nothing a client says about a payment is taken
 * on trust, and reporting the same signature twice changes nothing (`dedupe`).
 *
 * Nobody is notified about their own action, about someone they blocked, about a kind they
 * switched off, or while their account is closed.
 */

type NewNotification = {
  recipient: string;
  kind: NotificationKind;
  actor?: string | null;
  post?: string | null;
  amount?: bigint | null;
  detail?: { event?: NotificationEvent; text?: string; gated?: boolean };
  /** Unique per recipient: the same event never notifies anyone twice. */
  dedupe: string;
};

/** Writes the notifications that should exist; returns how many were new. */
export async function notify(items: NewNotification[]): Promise<number> {
  const candidates = items.filter((item) => item.recipient && item.recipient !== item.actor);
  if (candidates.length === 0) return 0;

  const recipients = [...new Set(candidates.map((item) => item.recipient))];
  const json = JSON.stringify(recipients);
  const [muted, blocks, closed] = await Promise.all([
    query<{ wallet: string; muted: unknown }>(
      "select wallet, muted from notification_settings where wallet in (select jsonb_array_elements_text($1::text::jsonb))",
      [json],
    ),
    query<{ blocker: string; blocked: string }>(
      "select blocker, blocked from blocks where blocker in (select jsonb_array_elements_text($1::text::jsonb))",
      [json],
    ),
    query<{ wallet: string }>(
      "select wallet from closed_accounts where wallet in (select jsonb_array_elements_text($1::text::jsonb))",
      [json],
    ),
  ]);
  const mutedBy = new Map(muted.map((row) => [row.wallet, readMuted(row.muted)]));
  const blockedPairs = new Set(blocks.map((row) => `${row.blocker}>${row.blocked}`));
  const closedSet = new Set(closed.map((row) => row.wallet));

  let created = 0;
  const reached = new Set<string>();
  for (const item of candidates) {
    if (closedSet.has(item.recipient)) continue;
    if (mutedBy.get(item.recipient)?.includes(item.kind)) continue;
    if (item.actor && blockedPairs.has(`${item.recipient}>${item.actor}`)) continue;
    const rows = await query(
      `insert into notifications (recipient, kind, actor, post, amount, detail, dedupe)
       values ($1, $2, $3, $4, $5, $6::text::jsonb, $7)
       on conflict (recipient, dedupe) do nothing
       returning id`,
      [
        item.recipient,
        item.kind,
        item.actor ?? null,
        item.post ?? null,
        item.amount === undefined || item.amount === null ? null : item.amount.toString(),
        JSON.stringify(item.detail ?? {}),
        item.dedupe,
      ],
    );
    created += rows.length;
    if (rows.length > 0) reached.add(item.recipient);
  }
  // Each recipient's bell refreshes at once instead of at its next poll.
  await broadcast([...reached].map((wallet) => ({ channel: CHANNELS.wallet(wallet), event: "notification" as const })));
  return created;
}

function readMuted(value: unknown): NotificationKind[] {
  const parsed = typeof value === "string" ? (JSON.parse(value) as unknown) : value;
  return Array.isArray(parsed) ? parsed.filter(isNotificationKind) : [];
}

// ---------------------------------------------------------------------------
// Off-chain events
// ---------------------------------------------------------------------------

export async function notifyComment(
  commenter: string,
  post: Address,
  commentId: string,
  body: string,
): Promise<void> {
  const creator = (await getPost(post))?.post.creator;
  if (!creator) return;
  await notify([
    {
      recipient: creator,
      kind: "comment",
      actor: commenter,
      post,
      detail: { text: body.slice(0, 120) },
      dedupe: `comment:${commentId}`,
    },
  ]);
}

export async function notifyFollow(follower: string, followee: string): Promise<void> {
  // Once per follower, ever: following, unfollowing and following again is not news twice.
  await notify([
    { recipient: followee, kind: "follower", actor: follower, dedupe: `follow:${follower}` },
  ]);
}

export async function notifyStory(creator: string, storyId: string, access: StoryAccess): Promise<void> {
  const followers = await query<{ follower: string }>("select follower from follows where followee = $1", [
    creator,
  ]);
  await notify(
    followers.map((row) => ({
      recipient: row.follower,
      kind: "story" as const,
      actor: creator,
      detail: { gated: access !== "public" },
      dedupe: `story:${storyId}`,
    })),
  );
}

// ---------------------------------------------------------------------------
// On-chain events, from a confirmed transaction
// ---------------------------------------------------------------------------

async function backersOf(post: Address): Promise<string[]> {
  const contributions = await listContributions(post).catch(() => []);
  return [...new Set(contributions.map((entry) => entry.data.supporter as string))];
}

/**
 * Reads one transaction from the chain and notifies whoever its Vouch events concern.
 * Returns how many notifications were new (0 for an unknown or failed transaction).
 */
export async function notifyFromTransaction(signature: string): Promise<number> {
  const tx = await transactionEvents(signature);
  if (!tx) return 0;
  const items: NewNotification[] = [];
  // Pages showing what this transaction changed refetch now.
  const hints: RealtimeHint[] = [];
  for (const event of tx.events) {
    if (event.kind === "contributed") {
      hints.push({ channel: CHANNELS.post(event.post), event: "money" }, { channel: CHANNELS.feed, event: "money" });
    } else if (event.kind === "tipped") {
      hints.push({ channel: CHANNELS.feed, event: "money" });
    } else if ("post" in event) {
      hints.push({ channel: CHANNELS.post(event.post), event: "status" });
    }
  }
  await broadcast(hints);
  for (const [index, event] of tx.events.entries()) {
    const dedupe = `tx:${signature}:${index}`;
    switch (event.kind) {
      case "contributed":
        items.push({
          recipient: event.creator,
          kind: "contribution",
          actor: event.supporter,
          post: event.post,
          amount: event.amount,
          dedupe,
        });
        break;
      case "tipped":
        items.push({
          recipient: event.creator,
          kind: "tip",
          actor: event.supporter,
          amount: event.amount,
          dedupe,
        });
        break;
      case "proofSubmitted": {
        const creator = (await getPost(event.post))?.post.creator ?? null;
        for (const backer of await backersOf(event.post)) {
          items.push({
            recipient: backer,
            kind: "promise",
            actor: creator,
            post: event.post,
            detail: { event: "proofSubmitted" },
            dedupe,
          });
        }
        break;
      }
      case "proofApproved":
      case "promiseDisputed": {
        const creator = (await getPost(event.post))?.post.creator;
        if (creator) {
          items.push({
            recipient: creator,
            kind: "promise",
            actor: event.supporter,
            post: event.post,
            detail: { event: event.kind },
            dedupe,
          });
        }
        break;
      }
      case "disputeResolved": {
        const creator = (await getPost(event.post))?.post.creator;
        const recipients = [...(creator ? [creator as string] : []), ...(await backersOf(event.post))];
        for (const recipient of new Set(recipients)) {
          items.push({
            recipient,
            kind: "promise",
            post: event.post,
            detail: { event: event.creatorWins ? "ruledKept" : "ruledBroken" },
            dedupe,
          });
        }
        break;
      }
      case "spinRequested": {
        const creator = (await getPost(event.post))?.post.creator ?? null;
        for (const backer of await backersOf(event.post)) {
          items.push({
            recipient: backer,
            kind: "wheel",
            actor: creator,
            post: event.post,
            detail: { event: "spinning" },
            // Asking the oracle again is the same spin.
            dedupe: `wheel-spinning:${event.post}`,
          });
        }
        break;
      }
      case "auctionSettled": {
        const entry = await getPost(event.post);
        if (entry) await notifyWheelSettled(event.post, entry.post.creator, entry.auction?.options[event.winnerIndex]?.label);
        break;
      }
      default:
        break;
    }
  }
  return notify(items);
}

/**
 * A wheel that stopped. The VRF oracle's answer arrives in a transaction no client of ours
 * sends, so this also runs when a settled auction is read (see the post route); the dedupe key
 * is the post, so whichever comes first notifies and the other changes nothing.
 */
export async function notifyWheelSettled(
  post: string,
  creator: string,
  winner: string | undefined,
): Promise<void> {
  const known = await query("select 1 as yes from notifications where dedupe = $1 limit 1", [
    `wheel-settled:${post}`,
  ]);
  if (known.length > 0) return;
  await broadcast([{ channel: CHANNELS.post(post), event: "status" }]);
  const recipients = new Set([creator, ...(await backersOf(post as Address))]);
  await notify(
    [...recipients].map((recipient) => ({
      recipient,
      kind: "wheel" as const,
      post,
      detail: { event: "settled" as const, text: winner },
      dedupe: `wheel-settled:${post}`,
    })),
  );
}

/** Called with every read of a post: a settled wheel notifies once. */
export async function noticeSettledWheel(post: PostDto): Promise<void> {
  const auction = post.auction;
  if (!auction || auction.mode === "topWins") return;
  if (auction.winnerIndex === 255 || auction.settledTs === 0) return;
  await notifyWheelSettled(post.address, post.creator, auction.options[auction.winnerIndex]?.label);
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

type Row = {
  id: string | number;
  kind: string;
  actor: string | null;
  post: string | null;
  amount: string | number | bigint | null;
  detail: unknown;
  created_at: string | Date;
  read_at: string | Date | null;
};

/** Kinds this wallet switched off. */
export async function mutedKinds(wallet: string): Promise<NotificationKind[]> {
  const rows = await query<{ muted: unknown }>("select muted from notification_settings where wallet = $1", [
    wallet,
  ]);
  return rows[0] ? readMuted(rows[0].muted) : [];
}

export async function setMutedKinds(wallet: string, kinds: NotificationKind[]): Promise<void> {
  await query(
    `insert into notification_settings (wallet, muted, updated_at) values ($1, $2::text::jsonb, now())
     on conflict (wallet) do update set muted = excluded.muted, updated_at = now()`,
    [wallet, JSON.stringify([...new Set(kinds)])],
  );
}

/** The filter every read shares: the wallet's own rows, minus muted kinds and blocked actors. */
const VISIBLE = `recipient = $1
  and not (kind in (select jsonb_array_elements_text($2::text::jsonb)))
  and (actor is null or actor not in (select blocked from blocks where blocker = $1))`;

export const PAGE_SIZE = 30;

export async function listNotifications(
  wallet: string,
  before?: string,
): Promise<{ items: NotificationDto[]; unread: number; nextBefore: string | null }> {
  const muted = JSON.stringify(await mutedKinds(wallet));
  const cursor = before && /^\d{1,18}$/.test(before) ? before : null;
  const [rows, unread, posts] = await Promise.all([
    query<Row>(
      `select id, kind, actor, post, amount, detail, created_at, read_at from notifications
       where ${VISIBLE} ${cursor ? "and id < $3" : ""}
       order by id desc limit ${PAGE_SIZE + 1}`,
      cursor ? [wallet, muted, cursor] : [wallet, muted],
    ),
    unreadCount(wallet, muted),
    listPosts().catch(() => []),
  ]);
  const page = rows.slice(0, PAGE_SIZE);
  const titles = new Map(posts.map((entry) => [entry.address as string, entry.data.title]));
  const authors = await loadAuthors(page.map((row) => row.actor).filter((value): value is string => Boolean(value)));
  const items = page.map((row): NotificationDto => {
    const detail = (typeof row.detail === "string" ? JSON.parse(row.detail) : row.detail ?? {}) as {
      event?: NotificationEvent;
      text?: string;
      gated?: boolean;
    };
    return {
      id: String(row.id),
      kind: isNotificationKind(row.kind) ? row.kind : "comment",
      actor: row.actor ? (authors.get(row.actor) ?? null) : null,
      post: row.post,
      postTitle: row.post ? (titles.get(row.post) ?? null) : null,
      amount: row.amount === null ? null : BigInt(row.amount).toString(),
      event: detail.event ?? null,
      text: typeof detail.text === "string" ? detail.text : null,
      gated: detail.gated === true,
      createdAt: new Date(row.created_at).toISOString(),
      read: row.read_at !== null,
    };
  });
  return {
    items,
    unread,
    nextBefore: rows.length > PAGE_SIZE ? String(page.at(-1)!.id) : null,
  };
}

export async function unreadCount(wallet: string, mutedJson?: string): Promise<number> {
  const muted = mutedJson ?? JSON.stringify(await mutedKinds(wallet));
  const rows = await query<{ total: number | string }>(
    `select count(*) as total from notifications where ${VISIBLE} and read_at is null`,
    [wallet, muted],
  );
  return Number(rows[0]?.total ?? 0);
}

/** Marks some or all of the wallet's own notifications as read. */
export async function markRead(wallet: string, ids: string[] | "all"): Promise<void> {
  if (ids === "all") {
    await query("update notifications set read_at = now() where recipient = $1 and read_at is null", [wallet]);
    return;
  }
  const valid = ids.filter((id) => /^\d{1,18}$/.test(id));
  if (valid.length === 0) return;
  await query(
    `update notifications set read_at = now()
     where recipient = $1 and read_at is null
       and id in (select (jsonb_array_elements_text($2::text::jsonb))::bigint)`,
    [wallet, JSON.stringify(valid)],
  );
}
