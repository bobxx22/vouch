import { z } from "zod";

import {
  assertSameOrigin,
  fail,
  parseAddress,
  readBody,
  requireWallet,
  later,
  route,
} from "@/lib/server/api";
import { assertOpen } from "@/lib/server/accounts";
import { eitherBlocked } from "@/lib/server/blocks";
import { notifyFollow } from "@/lib/server/notifications";
import { setFollow } from "@/lib/server/profiles";

const Body = z.object({ wallet: z.string(), follow: z.boolean() });

export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const follower = await requireWallet();
  await assertOpen(follower);
  const body = await readBody(request, Body);
  const followee = parseAddress(body.wallet, "wallet");
  if (followee === follower) fail(400, "You cannot follow yourself.");
  if (body.follow && (await eitherBlocked(follower, followee))) {
    fail(403, "You can't follow this account.");
  }
  await setFollow(follower, followee, body.follow);
  if (body.follow) later(() => notifyFollow(follower, followee));
  return Response.json({ following: body.follow });
});
