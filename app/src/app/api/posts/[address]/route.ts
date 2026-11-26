import { fail, parseAddress, route } from "@/lib/server/api";
import { query } from "@/lib/server/db";
import { getPostDto } from "@/lib/server/posts";
import { getSessionWallet } from "@/lib/server/session";

export const GET = route(async (_request: Request, ctx: RouteContext<"/api/posts/[address]">) => {
  const address = parseAddress((await ctx.params).address, "post address");
  const post = await getPostDto(address);
  if (!post) fail(404, "This post does not exist on-chain.");

  const viewer = await getSessionWallet();
  const liked = viewer
    ? (await query("select 1 as yes from likes where wallet = $1 and post = $2", [viewer, address]))
        .length > 0
    : false;
  return Response.json({ post, liked });
});
