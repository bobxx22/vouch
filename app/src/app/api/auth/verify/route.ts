import { z } from "zod";

import { assertSameOrigin, fail, readBody, route } from "@/lib/server/api";
import { saveProfile } from "@/lib/server/profiles";
import { completeSignIn } from "@/lib/server/session";

const Body = z.object({
  address: z.string().min(32).max(44),
  signature: z.string().min(64).max(100),
});

/** Finishes a wallet sign-in and sets the session cookie. */
export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const { address, signature } = await readBody(request, Body);
  const wallet = await completeSignIn(address, signature);
  if (!wallet) fail(401, "The signature does not match. Try signing in again.");
  // Make sure a profile row exists and carries the on-chain username.
  await saveProfile(wallet, {});
  return Response.json({ wallet });
});
