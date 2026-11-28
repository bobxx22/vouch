import { z } from "zod";

import { assertSameOrigin, fail, parseAddress, readBody, requireWallet, route } from "@/lib/server/api";
import { getPost } from "@/lib/server/chain";
import { fileReport } from "@/lib/server/curation";
import { REPORT_NOTE_MAX, REPORT_REASONS } from "@/lib/shared/curation";

const Body = z.object({
  reason: z.enum(REPORT_REASONS),
  note: z.string().trim().max(REPORT_NOTE_MAX).optional(),
});

/** Reports a post to the moderator. One report per reporter and post; a new one replaces it. */
export const POST = route(
  async (request: Request, ctx: RouteContext<"/api/posts/[address]/report">) => {
    assertSameOrigin(request);
    const reporter = await requireWallet();
    const post = parseAddress((await ctx.params).address, "post address");
    const { reason, note } = await readBody(request, Body);
    const creator = (await getPost(post))?.post.creator;
    if (!creator) fail(404, "This post does not exist on-chain.");
    if (creator === reporter) fail(400, "You can't report your own post.");
    await fileReport(reporter, post, creator, reason, note || null);
    return Response.json({ reported: true });
  },
);
