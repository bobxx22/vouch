import "server-only";

import type { Address } from "@solana/kit";

import { fail } from "./api";
import { query, queryOne } from "./db";
import { deleteUserData } from "./user-data";

/**
 * Closing an account. A wallet's on-chain records (username, posts, contributions, tips,
 * reputation) are program accounts that nobody can delete. What closing does is everything
 * the app itself controls: the off-chain data is deleted (the same deletion as "Delete my
 * data"), and the wallet is listed as closed, which keeps its profile and posts out of the
 * feed, the search and the story row. Post pages stay reachable by their address, because
 * supporters may still need them to take refunds. Reopening removes the listing.
 */

export async function isClosed(wallet: string): Promise<boolean> {
  return Boolean(await queryOne("select 1 as yes from closed_accounts where wallet = $1", [wallet]));
}

/** Every closed wallet. Small by nature; read once per feed request. */
export async function closedWallets(): Promise<Set<string>> {
  const rows = await query<{ wallet: string }>("select wallet from closed_accounts");
  return new Set(rows.map((row) => row.wallet));
}

export async function closeAccount(wallet: Address) {
  const deleted = await deleteUserData(wallet);
  await query(
    "insert into closed_accounts (wallet) values ($1) on conflict (wallet) do nothing",
    [wallet],
  );
  return deleted;
}

/**
 * A closed account is read-only off-chain until its owner reopens it: anything it wrote would
 * appear under a profile that is meant to be gone.
 */
export async function assertOpen(wallet: string): Promise<void> {
  if (await isClosed(wallet)) fail(403, "Your account is closed. Reopen it in Settings first.");
}

export async function reopenAccount(wallet: Address): Promise<void> {
  await query("delete from closed_accounts where wallet = $1", [wallet]);
}
