import { z } from "zod";

import { assertOpen } from "@/lib/server/accounts";
import { assertSameOrigin, fail, parseAddress, readBody, requireWallet, route } from "@/lib/server/api";
import { setMuted } from "@/lib/server/curation";

const Body = z.object({ creator: z.string(), muted: z.boolean() });

/** "Not interested in this creator": their posts leave the signed-in wallet's feed. */
export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const wallet = await requireWallet();
  await assertOpen(wallet);
  const body = await readBody(request, Body);
  const creator = parseAddress(body.creator, "creator");
  if (creator === wallet) fail(400, "You can't mute yourself.");
  await setMuted(wallet, creator, body.muted);
  return Response.json({ muted: body.muted });
});
