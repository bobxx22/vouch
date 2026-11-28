import { z } from "zod";

import { assertSameOrigin, fail, readBody, route } from "@/lib/server/api";
import { notifyFromTransaction } from "@/lib/server/notifications";
import { allow, clientKey } from "@/lib/server/rate-limit";

/** A base58 transaction signature: 64 bytes, 86 to 88 characters. */
const Body = z.object({ signature: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{80,90}$/) });

/** Reports a client may make: one per transaction it sends, with room for a busy venue. */
const REPORTS_PER_WINDOW = 600;
const WINDOW_MS = 10 * 60 * 1000;

/**
 * "This transaction just confirmed": the app reports the signature of each transaction it
 * sends, and the server reads that transaction from the chain to notify whoever it concerns.
 * The report itself proves nothing and needs no session; only the chain's answer counts, and
 * the same signature reported again notifies nobody twice.
 */
export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const client = clientKey(request);
  if (client && !allow("tx-report", client, REPORTS_PER_WINDOW, WINDOW_MS)) {
    fail(429, "Too many requests. Slow down and try again in a few minutes.");
  }
  const { signature } = await readBody(request, Body);
  return Response.json({ notified: await notifyFromTransaction(signature) });
});
