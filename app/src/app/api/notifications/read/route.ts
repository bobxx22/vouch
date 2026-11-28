import { z } from "zod";

import { assertSameOrigin, readBody, requireWallet, route } from "@/lib/server/api";
import { markRead, unreadCount } from "@/lib/server/notifications";

const Body = z.union([
  z.object({ all: z.literal(true) }),
  z.object({ ids: z.array(z.string().max(20)).min(1).max(100) }),
]);

/** Marks the signed-in wallet's own notifications as read: some (`ids`) or all. */
export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const wallet = await requireWallet();
  const body = await readBody(request, Body);
  await markRead(wallet, "all" in body ? "all" : body.ids);
  return Response.json({ unread: await unreadCount(wallet) });
});
