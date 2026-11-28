import "server-only";

import type { Address, Signature } from "@solana/kit";

import { eventsFromLogs, type VouchEvent } from "@/lib/shared/vouch-events";
import { PROGRAM_ADDRESS } from "@/lib/solana/deployment";

import { rpc } from "./chain";

/**
 * Transactions read back from the chain: what the Vouch program did in them, according to the
 * events it emitted. The server trusts no claim about a payment, only a confirmed transaction.
 */

export type TxEvents = {
  signature: string;
  /** Unix seconds; 0 when the cluster no longer knows. */
  blockTime: number;
  events: VouchEvent[];
};

/** A confirmed transaction does not change, so what was read once is kept (bounded). */
const MAX_CACHED = 4_000;
const globalForTx = globalThis as unknown as { __vouchTxEvents?: Map<string, TxEvents> };
const cache = (globalForTx.__vouchTxEvents ??= new Map<string, TxEvents>());

/**
 * The Vouch events of one transaction. `null` when the cluster does not know the signature
 * (yet); a failed transaction has no events, because it changed nothing.
 */
export async function transactionEvents(signature: string): Promise<TxEvents | null> {
  const hit = cache.get(signature);
  if (hit) return hit;
  const tx = await rpc
    .getTransaction(signature as Signature, {
      encoding: "json",
      maxSupportedTransactionVersion: 0,
      commitment: "confirmed",
    })
    .send();
  if (!tx) return null;
  const result: TxEvents = {
    signature,
    blockTime: Number(tx.blockTime ?? 0),
    events: tx.meta?.err ? [] : eventsFromLogs(tx.meta?.logMessages ?? [], PROGRAM_ADDRESS),
  };
  if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value!);
  cache.set(signature, result);
  return result;
}

/** Runs `work` over `items`, at most `limit` at a time, keeping the order of the input. */
export async function mapLimited<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const lanes = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      out[index] = await work(items[index]!);
    }
  });
  await Promise.all(lanes);
  return out;
}

/** How far back a wallet's history reaches: its latest transactions of any kind. */
const HISTORY_DEPTH = 50;

/**
 * The money a wallet moved through Vouch, newest first: contributions and tips it sent,
 * refunds it received, claims of its own posts. Read from its latest transactions.
 */
export async function walletMoneyEvents(wallet: Address): Promise<TxEvents[]> {
  const signatures = await rpc
    .getSignaturesForAddress(wallet, { limit: HISTORY_DEPTH, commitment: "confirmed" })
    .send();
  const usable = signatures.filter((entry) => !entry.err);
  const read = await mapLimited(usable, 6, (entry) =>
    transactionEvents(entry.signature).catch(() => null),
  );
  return read
    .filter((entry): entry is TxEvents => entry !== null)
    .map((entry) => ({
      ...entry,
      events: entry.events.filter(
        (event) =>
          ((event.kind === "contributed" || event.kind === "tipped" || event.kind === "refunded") &&
            event.supporter === wallet) ||
          (event.kind === "claimed" && event.creator === wallet),
      ),
    }))
    .filter((entry) => entry.events.length > 0);
}
