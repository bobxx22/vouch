import { route } from "@/lib/server/api";
import { unreadCount } from "@/lib/server/notifications";
import { getSessionWallet } from "@/lib/server/session";

/** How many of the signed-in wallet's notifications are unread (0 without a session). */
export const GET = route(async () => {
  const wallet = await getSessionWallet();
  return Response.json(
    { unread: wallet ? await unreadCount(wallet) : 0 },
    { headers: { "cache-control": "no-store" } },
  );
});
