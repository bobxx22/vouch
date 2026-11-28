import "server-only";

import type { Address } from "@solana/kit";

import type { LiveEventDto, SuggestionDto } from "@/lib/shared/discover";
import { PROGRAM_ADDRESS } from "@/lib/solana/deployment";

import { closedWallets } from "./accounts";
import { blockedBy } from "./blocks";
import { cached, listPosts, listProfiles, rpc } from "./chain";
import { feedFiltersOf } from "./curation";
import { query } from "./db";
import { loadAuthors, loadProfileRows } from "./mappers";
import { listFollowing } from "./profiles";
import { mapLimited, transactionEvents } from "./tx-events";

/**
 * What the right column of the feed shows next to the posts: money moving on-chain right now,
 * and creators worth following. Both read the chain; neither stores anything.
 */

/** How far back the program's history is read for the live list. */
const LIVE_DEPTH = 40;

/**
 * The latest contributions and tips, newest first, decoded from the program's own events in
 * its latest transactions (each transaction is read once and remembered).
 */
export async function liveMoneyEvents(limit = 8): Promise<LiveEventDto[]> {
  const signatures = await cached("program-signatures", 8_000, () =>
    rpc.getSignaturesForAddress(PROGRAM_ADDRESS, { limit: LIVE_DEPTH, commitment: "confirmed" }).send(),
  );
  const usable = signatures.filter((entry) => !entry.err);
  const transactions = await mapLimited(usable, 6, (entry) =>
    transactionEvents(entry.signature).catch(() => null),
  );
  const raw: {
    signature: string;
    blockTime: number;
    kind: "contribution" | "tip";
    amount: bigint;
    supporter: string;
    creator: string;
    post: string | null;
  }[] = [];
  for (const tx of transactions) {
    if (!tx) continue;
    for (const event of tx.events) {
      if (event.kind === "contributed") {
        raw.push({
          signature: tx.signature,
          blockTime: tx.blockTime,
          kind: "contribution",
          amount: event.amount,
          supporter: event.supporter,
          creator: event.creator,
          post: event.post,
        });
      } else if (event.kind === "tipped") {
        raw.push({
          signature: tx.signature,
          blockTime: tx.blockTime,
          kind: "tip",
          amount: event.amount,
          supporter: event.supporter,
          creator: event.creator,
          post: null,
        });
      }
    }
  }
  const recent = raw.sort((a, b) => b.blockTime - a.blockTime).slice(0, limit);
  if (recent.length === 0) return [];
  const [authors, posts] = await Promise.all([
    loadAuthors(recent.flatMap((event) => [event.supporter, event.creator])),
    listPosts().catch(() => []),
  ]);
  const titles = new Map(posts.map((entry) => [entry.address as string, entry.data.title]));
  return recent.map((event) => ({
    signature: event.signature,
    blockTime: event.blockTime,
    kind: event.kind,
    amount: event.amount.toString(),
    supporter: authors.get(event.supporter)!,
    creator: authors.get(event.creator)!,
    post: event.post,
    postTitle: event.post ? (titles.get(event.post) ?? null) : null,
  }));
}

/**
 * Creators the viewer does not follow yet, the ones with the strongest on-chain record first:
 * campaigns carried through to a payout, then money received, then posts.
 */
export async function suggestedCreators(viewer: Address | undefined, limit = 3): Promise<SuggestionDto[]> {
  const [profiles, following, blocked, closed, own] = await Promise.all([
    listProfiles(),
    viewer ? listFollowing(viewer) : Promise.resolve([] as string[]),
    blockedBy(viewer),
    closedWallets(),
    feedFiltersOf(viewer),
  ]);
  const skip = new Set<string>([...following, ...blocked, ...closed, ...own.mutedCreators]);
  if (viewer) skip.add(viewer);
  const ranked = [...profiles.entries()]
    .filter(([wallet, profile]) => !skip.has(wallet) && profile.postCount > 0n)
    .map(([wallet, profile]) => ({
      wallet,
      record: profile.asksFunded + profile.promisesKept + profile.auctionsHeld,
      received: profile.totalReceived,
      posts: Number(profile.postCount),
    }))
    .sort(
      (a, b) =>
        b.record - a.record || Number(b.received - a.received) || b.posts - a.posts,
    )
    .slice(0, limit);
  if (ranked.length === 0) return [];
  const wallets = ranked.map((entry) => entry.wallet);
  const [authors, details, followers] = await Promise.all([
    loadAuthors(wallets),
    loadProfileRows(wallets),
    query<{ followee: string; total: number | string }>(
      `select followee, count(*) as total from follows
       where followee in (select jsonb_array_elements_text($1::text::jsonb)) group by followee`,
      [JSON.stringify(wallets)],
    ),
  ]);
  const followerCount = new Map(followers.map((row) => [row.followee, Number(row.total)]));
  return ranked.map((entry) => ({
    ...authors.get(entry.wallet)!,
    bio: details.get(entry.wallet)?.bio ?? null,
    onChain: true,
    followers: followerCount.get(entry.wallet) ?? 0,
    totalReceived: entry.received.toString(),
    trackRecord: entry.record,
  }));
}
