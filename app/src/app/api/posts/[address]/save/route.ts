import { z } from "zod";

import { assertOpen } from "@/lib/server/accounts";
import { assertSameOrigin, parseAddress, readBody, requireWallet, route } from "@/lib/server/api";
import { setSaved } from "@/lib/server/curation";

const Body = z.object({ saved: z.boolean() });

/** Saves a post to the signed-in wallet's bookmarks, or removes it. */
export const POST = route(
  async (request: Request, ctx: RouteContext<"/api/posts/[address]/save">) => {
    assertSameOrigin(request);
    const wallet = await requireWallet();
    await assertOpen(wallet);
    const post = parseAddress((await ctx.params).address, "post address");
    const body = await readBody(request, Body);
    await setSaved(wallet, post, body.saved);
    return Response.json({ saved: body.saved });
  },
);
