import { moneyHistoryOf } from "@/lib/server/activity";
import { assertNotCrossSite, requireWallet, route } from "@/lib/server/api";

/**
 * The signed-in wallet's contributions, tips, refunds and claims, read from its confirmed
 * transactions on-chain. The chain is public, but the server only does this work for the
 * wallet that asks about itself.
 */
export const GET = route(async (request: Request) => {
  assertNotCrossSite(request);
  const wallet = await requireWallet();
  return Response.json({ entries: await moneyHistoryOf(wallet) });
});
