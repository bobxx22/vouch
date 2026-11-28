import { activityOf } from "@/lib/server/activity";
import { assertNotCrossSite, requireWallet, route } from "@/lib/server/api";

/** The signed-in wallet's comments, likes, follows and stories. Never another wallet's. */
export const GET = route(async (request: Request) => {
  assertNotCrossSite(request);
  const wallet = await requireWallet();
  return Response.json({ activity: await activityOf(wallet) });
});
