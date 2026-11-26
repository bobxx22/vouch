import { parseAddress, route } from "@/lib/server/api";
import { getSupportTotal, listContributionsBy } from "@/lib/server/chain";
import { getFeed } from "@/lib/server/posts";

/**
 * What a wallet currently has in escrow: its open contributions with the posts they belong
 * to. `?creator=<wallet>` additionally returns the wallet's lifetime support of that creator
 * (the number supporter-gated stories check).
 */
export const GET = route(
  async (request: Request, ctx: RouteContext<"/api/wallets/[address]/support">) => {
    const wallet = parseAddress((await ctx.params).address, "wallet address");
    const creator = new URL(request.url).searchParams.get("creator");

    const [contributions, posts, supportTotal] = await Promise.all([
      listContributionsBy(wallet),
      getFeed({ includeClosed: true }),
      creator
        ? getSupportTotal(parseAddress(creator, "creator"), wallet)
        : Promise.resolve(undefined),
    ]);
    const byAddress = new Map(posts.map((post) => [post.address, post]));

    return Response.json({
      supportTotal: supportTotal?.toString() ?? null,
      contributions: contributions
        .map((entry) => ({
          post: byAddress.get(entry.data.post),
          amount: entry.data.amount.toString(),
          approved: entry.data.approved,
        }))
        .filter((entry) => entry.post),
    });
  },
);
