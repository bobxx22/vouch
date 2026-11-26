import { parseAddress, route } from "@/lib/server/api";
import { rpc } from "@/lib/server/chain";
import { auctionPda } from "@/lib/solana/pdas";

/**
 * Recent transactions that touched a post (and, for auctions, its wheel state), newest first.
 * The UI links them so that every claim on the page can be checked in the Explorer: the
 * randomness callback of a wheel is simply the last successful transaction on the auction account.
 */
export const GET = route(
  async (request: Request, ctx: RouteContext<"/api/posts/[address]/history">) => {
    const post = parseAddress((await ctx.params).address, "post address");
    const target =
      new URL(request.url).searchParams.get("account") === "auction" ? await auctionPda(post) : post;
    const signatures = await rpc
      .getSignaturesForAddress(target, { limit: 15, commitment: "confirmed" })
      .send();
    return Response.json({
      account: target,
      transactions: signatures.map((entry) => ({
        signature: entry.signature,
        blockTime: entry.blockTime === null ? null : Number(entry.blockTime),
        failed: entry.err !== null,
      })),
    });
  },
);
