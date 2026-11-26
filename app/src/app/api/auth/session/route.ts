import { assertSameOrigin, route } from "@/lib/server/api";
import { clearSession, getSessionWallet } from "@/lib/server/session";

export const GET = route(async () => Response.json({ wallet: (await getSessionWallet()) ?? null }));

export const DELETE = route(async (request: Request) => {
  assertSameOrigin(request);
  await clearSession();
  return Response.json({ wallet: null });
});
