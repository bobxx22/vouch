import { z } from "zod";

import { assertNotCrossSite, assertSameOrigin, readBody, requireWallet, route } from "@/lib/server/api";
import { mutedKinds, setMutedKinds } from "@/lib/server/notifications";
import { NOTIFICATION_KINDS } from "@/lib/shared/notifications";

/** The kinds of notification the signed-in wallet switched off. */
export const GET = route(async (request: Request) => {
  assertNotCrossSite(request);
  const wallet = await requireWallet();
  return Response.json({ muted: await mutedKinds(wallet) });
});

const Body = z.object({ muted: z.array(z.enum(NOTIFICATION_KINDS)).max(NOTIFICATION_KINDS.length) });

export const PUT = route(async (request: Request) => {
  assertSameOrigin(request);
  const wallet = await requireWallet();
  const { muted } = await readBody(request, Body);
  await setMutedKinds(wallet, muted);
  return Response.json({ muted: await mutedKinds(wallet) });
});
