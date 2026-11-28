import { z } from "zod";

import { assertOpen } from "@/lib/server/accounts";
import { assertSameOrigin, parseAddress, readBody, requireWallet, route } from "@/lib/server/api";
import { setHidden } from "@/lib/server/curation";

const Body = z.object({ hidden: z.boolean() });

/** Hides a post from the signed-in wallet's feed, or shows it again. */
export const POST = route(
  async (request: Request, ctx: RouteContext<"/api/posts/[address]/hide">) => {
    assertSameOrigin(request);
    const wallet = await requireWallet();
    await assertOpen(wallet);
    const post = parseAddress((await ctx.params).address, "post address");
    const body = await readBody(request, Body);
    await setHidden(wallet, post, body.hidden);
    return Response.json({ hidden: body.hidden });
  },
);
