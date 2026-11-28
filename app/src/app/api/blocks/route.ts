import { z } from "zod";

import { assertSameOrigin, fail, parseAddress, readBody, requireWallet, route } from "@/lib/server/api";
import { setBlock } from "@/lib/server/blocks";

const Body = z.object({ wallet: z.string(), block: z.boolean() });

/** Blocks or unblocks a wallet for the signed-in wallet. Blocking also ends the follows both ways. */
export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const blocker = await requireWallet();
  const body = await readBody(request, Body);
  const blocked = parseAddress(body.wallet, "wallet");
  if (blocked === blocker) fail(400, "You cannot block yourself.");
  await setBlock(blocker, blocked, body.block);
  return Response.json({ blocked: body.block });
});
