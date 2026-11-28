import { isAddress } from "@solana/kit";

import { fail, later, parseAddress, route } from "@/lib/server/api";
import { getContribution } from "@/lib/server/chain";
import { query } from "@/lib/server/db";
import { noticeSettledWheel } from "@/lib/server/notifications";
import { getPostDto } from "@/lib/server/posts";
import { getSessionWallet } from "@/lib/server/session";

/**
 * One post with its off-chain content. `?viewer=<wallet>` adds that wallet's contribution,
 * read fresh from its on-chain account (public data, so no session is needed for it).
 */
export const GET = route(async (request: Request, ctx: RouteContext<"/api/posts/[address]">) => {
  const address = parseAddress((await ctx.params).address, "post address");
  const post = await getPostDto(address);
  if (!post) fail(404, "This post does not exist on-chain.");
  // A wheel that stopped notifies its creator and backers once, whoever reads it first.
  later(() => noticeSettledWheel(post));

  const viewer = new URL(request.url).searchParams.get("viewer");
  const [sessionWallet, contribution] = await Promise.all([
    getSessionWallet(),
    viewer && isAddress(viewer) ? getContribution(address, viewer) : Promise.resolve(undefined),
  ]);
  const liked = sessionWallet
    ? (
        await query("select 1 as yes from likes where wallet = $1 and post = $2", [
          sessionWallet,
          address,
        ])
      ).length > 0
    : false;

  return Response.json({
    post,
    liked,
    contribution: contribution
      ? { amount: contribution.amount.toString(), approved: contribution.approved }
      : null,
  });
});
