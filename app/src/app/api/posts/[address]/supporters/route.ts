import { parseAddress, route } from "@/lib/server/api";
import { getPostSupporters } from "@/lib/server/posts";

/** Current contributors of a post, read from their on-chain contribution accounts. */
export const GET = route(
  async (_request: Request, ctx: RouteContext<"/api/posts/[address]/supporters">) => {
    const address = parseAddress((await ctx.params).address, "post address");
    return Response.json({ supporters: await getPostSupporters(address) });
  },
);
