import { z } from "zod";

import { assertSameOrigin, parseAddress, readBody, requireWallet, route } from "@/lib/server/api";
import { assertOpen } from "@/lib/server/accounts";
import { query, queryOne } from "@/lib/server/db";

const Body = z.object({ liked: z.boolean() });

export const POST = route(
  async (request: Request, ctx: RouteContext<"/api/posts/[address]/like">) => {
    assertSameOrigin(request);
    const wallet = await requireWallet();
    await assertOpen(wallet);
    const post = parseAddress((await ctx.params).address, "post address");
    const { liked } = await readBody(request, Body);
    if (liked) {
      await query("insert into likes (wallet, post) values ($1, $2) on conflict do nothing", [
        wallet,
        post,
      ]);
    } else {
      await query("delete from likes where wallet = $1 and post = $2", [wallet, post]);
    }
    const total = await queryOne<{ total: number | string }>(
      "select count(*) as total from likes where post = $1",
      [post],
    );
    return Response.json({ liked, likes: Number(total?.total ?? 0) });
  },
);
