import { z } from "zod";

import { assertSameOrigin, parseAddress, readBody, route } from "@/lib/server/api";
import { sponsorFaucet } from "@/lib/server/faucet";
import { clientKey } from "@/lib/server/rate-limit";

const Body = z.object({ address: z.string() });

/**
 * Sponsored faucet for devnet: sends test USDC (and a little SOL if the wallet is empty)
 * to the given address. No wallet signature needed.
 */
export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const { address } = await readBody(request, Body);
  return Response.json(
    await sponsorFaucet(parseAddress(address, "wallet address"), clientKey(request)),
  );
});
