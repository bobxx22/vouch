import { assertNotCrossSite, requireWallet, route } from "@/lib/server/api";
import { listNotifications } from "@/lib/server/notifications";

/** The signed-in wallet's notifications, newest first: `?before=<id>` continues a page. */
export const GET = route(async (request: Request) => {
  assertNotCrossSite(request);
  const wallet = await requireWallet();
  const before = new URL(request.url).searchParams.get("before") ?? undefined;
  return Response.json(await listNotifications(wallet, before));
});
