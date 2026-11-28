import { assertNotCrossSite, requireWallet, route } from "@/lib/server/api";
import { listBlocked } from "@/lib/server/blocks";

/** The people the signed-in wallet blocked. */
export const GET = route(async (request: Request) => {
  assertNotCrossSite(request);
  const wallet = await requireWallet();
  return Response.json({ blocked: await listBlocked(wallet) });
});
