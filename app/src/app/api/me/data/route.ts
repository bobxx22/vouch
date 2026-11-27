import { z } from "zod";

import {
  assertNotCrossSite,
  assertSameOrigin,
  fail,
  readBody,
  requireWallet,
  route,
} from "@/lib/server/api";
import { deleteUserData, exportUserData, usernameOf } from "@/lib/server/user-data";
import { confirmsDeletion, deletionPhrase } from "@/lib/shared/user-data";

/**
 * The signed-in wallet's own off-chain data. Neither handler takes a wallet from the request:
 * the only wallet they can act on is the one the session cookie was issued for.
 */

/** Everything the database holds about the signed-in wallet, as a JSON file. */
export const GET = route(async (request: Request) => {
  assertNotCrossSite(request);
  const wallet = await requireWallet();
  const data = await exportUserData(wallet);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="vouch-data-${wallet.slice(0, 8)}.json"`,
      "cache-control": "no-store",
    },
  });
});

const Body = z.object({ confirm: z.string().max(80) });

/**
 * Deletes the signed-in wallet's off-chain data. The body repeats what the person typed to
 * confirm (their @username), and the server checks it against the chain as well, so a stray
 * request cannot erase anything.
 */
export const DELETE = route(async (request: Request) => {
  assertSameOrigin(request);
  const wallet = await requireWallet();
  const { confirm } = await readBody(request, Body);
  const username = await usernameOf(wallet);
  if (!confirmsDeletion(confirm, username)) {
    fail(400, `Type ${deletionPhrase(username)} to confirm.`);
  }
  return Response.json({ deleted: await deleteUserData(wallet) });
});
