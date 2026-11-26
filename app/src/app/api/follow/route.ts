import { z } from "zod";

import {
  assertSameOrigin,
  fail,
  parseAddress,
  readBody,
  requireWallet,
  route,
} from "@/lib/server/api";
import { setFollow } from "@/lib/server/profiles";

const Body = z.object({ wallet: z.string(), follow: z.boolean() });

export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const follower = await requireWallet();
  const body = await readBody(request, Body);
  const followee = parseAddress(body.wallet, "wallet");
  if (followee === follower) fail(400, "You cannot follow yourself.");
  await setFollow(follower, followee, body.follow);
  return Response.json({ following: body.follow });
});
