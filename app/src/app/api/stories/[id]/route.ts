import { assertSameOrigin, requireWallet, route } from "@/lib/server/api";
import { deleteStory, markStorySeen } from "@/lib/server/stories";

/** Marks a story as seen by the signed-in viewer. */
export const POST = route(async (request: Request, ctx: RouteContext<"/api/stories/[id]">) => {
  assertSameOrigin(request);
  const viewer = await requireWallet();
  await markStorySeen(viewer, (await ctx.params).id);
  return Response.json({ ok: true });
});

export const DELETE = route(async (request: Request, ctx: RouteContext<"/api/stories/[id]">) => {
  assertSameOrigin(request);
  const creator = await requireWallet();
  await deleteStory(creator, (await ctx.params).id);
  return Response.json({ ok: true });
});
