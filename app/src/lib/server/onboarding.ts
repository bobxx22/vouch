import "server-only";

import type { Address } from "@solana/kit";

import { PostKind } from "@/generated/vouch";
import type { OnboardingDto } from "@/lib/shared/onboarding";

import { cached, listPosts, listSupportOf } from "./chain";
import { query } from "./db";
import { walletMoneyEvents } from "./tx-events";

/**
 * The "Try Vouch in 30 seconds" checklist, answered from the chain: each step is done when a
 * confirmed transaction of the wallet shows it, and the answer carries that transaction's
 * signature so the page can link it on Explorer.
 *
 * - back: a contribution to an ask or a promise;
 * - wheel: a contribution to an auction (backing an option);
 * - tip: a tip to a creator;
 * - unlock: the wallet's lifetime support of a creator (the `SupporterStats` account) reaches
 *   the threshold of one of that creator's live supporter-only stories.
 */
export async function onboardingOf(wallet: Address): Promise<OnboardingDto> {
  const [transactions, posts, support] = await Promise.all([
    walletMoneyEvents(wallet),
    listPosts().catch(() => []),
    cached(`support-of:${wallet}`, 5_000, () => listSupportOf(wallet)),
  ]);
  const kinds = new Map(posts.map((entry) => [entry.address as string, entry.data.kind]));

  const result: OnboardingDto = { back: null, wheel: null, tip: null, unlock: null };
  /** The latest transaction that paid each creator, for the unlock step's link. */
  const lastPayment = new Map<string, string>();
  // Newest first: the first match of each kind is the latest one.
  for (const tx of transactions) {
    for (const event of tx.events) {
      if (event.kind === "contributed") {
        const kind = kinds.get(event.post);
        if (kind === PostKind.Auction) result.wheel ??= tx.signature;
        else if (kind !== undefined) result.back ??= tx.signature;
        if (!lastPayment.has(event.creator)) lastPayment.set(event.creator, tx.signature);
      } else if (event.kind === "tipped") {
        result.tip ??= tx.signature;
        if (!lastPayment.has(event.creator)) lastPayment.set(event.creator, tx.signature);
      }
    }
  }

  const totals = new Map(support.map((entry) => [entry.data.creator as string, entry.data.totalAmount]));
  if (totals.size > 0) {
    const stories = await query<{ creator: string; min_support: string | number | bigint }>(
      `select creator, min_support from stories
       where access = 'supporters' and expires_at > now()
         and creator in (select jsonb_array_elements_text($1::text::jsonb))`,
      [JSON.stringify([...totals.keys()])],
    );
    const opened = stories.find((story) => (totals.get(story.creator) ?? 0n) >= BigInt(story.min_support));
    if (opened) result.unlock = lastPayment.get(opened.creator) ?? "";
  }
  return result;
}
