import { z } from "zod";

import { closeAccount, reopenAccount } from "@/lib/server/accounts";
import { assertSameOrigin, fail, readBody, requireWallet, route } from "@/lib/server/api";
import { usernameOf } from "@/lib/server/user-data";
import { confirmsDeletion, deletionPhrase } from "@/lib/shared/user-data";

/**
 * Closing and reopening the signed-in wallet's account. Like the data routes, neither handler
 * takes a wallet from the request: only the session's wallet can be closed or reopened.
 */

const Body = z.object({ confirm: z.string().max(80) });

/** Deletes the off-chain data and hides the profile. The typed @username is checked again here. */
export const DELETE = route(async (request: Request) => {
  assertSameOrigin(request);
  const wallet = await requireWallet();
  const { confirm } = await readBody(request, Body);
  const username = await usernameOf(wallet);
  if (!confirmsDeletion(confirm, username)) {
    fail(400, `Type ${deletionPhrase(username)} to confirm.`);
  }
  return Response.json({ closed: true, deleted: await closeAccount(wallet) });
});

/** Reopens a closed account: the profile shows again; what was deleted stays deleted. */
export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const wallet = await requireWallet();
  await reopenAccount(wallet);
  return Response.json({ closed: false });
});
