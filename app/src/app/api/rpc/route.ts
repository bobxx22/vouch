import { SERVER_RPC_URL } from "@/lib/server/env";
import { allow, clientKey } from "@/lib/server/rate-limit";

/**
 * JSON-RPC proxy for the browser.
 *
 * The keyed RPC endpoint must not ship in the client bundle, and the public devnet endpoint
 * rate-limits aggressively, so the browser talks to this route instead. Only the methods the
 * app needs are forwarded.
 */
const ALLOWED_METHODS = new Set([
  "getAccountInfo",
  "getBalance",
  "getBlockHeight",
  "getEpochInfo",
  "getFeeForMessage",
  "getGenesisHash",
  "getHealth",
  "getLatestBlockhash",
  "getMinimumBalanceForRentExemption",
  "getMultipleAccounts",
  "getRecentPrioritizationFees",
  "getSignatureStatuses",
  "getSlot",
  "getTokenAccountBalance",
  "getTokenAccountsByOwner",
  "getTransaction",
  "getVersion",
  "isBlockhashValid",
  "sendTransaction",
  "simulateTransaction",
]);

const MAX_BODY_BYTES = 64 * 1024;
const MAX_BATCH = 20;
/**
 * Calls one client may make per window. A client is a network address, which a whole venue
 * can share, so this is sized for a few dozen people using the app at once: enough for them,
 * still useless as somebody's free RPC.
 */
const CALLS_PER_WINDOW = 6_000;
const WINDOW_MS = 5 * 60 * 1000;

/** A browser on another site must not use this endpoint (and our key's quota) as its RPC. */
function foreignOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return Boolean(host) && new URL(origin).host !== host;
  } catch {
    return true;
  }
}

type RpcCall = { method?: unknown };

export async function POST(request: Request): Promise<Response> {
  if (foreignOrigin(request)) {
    return Response.json({ error: "Cross-site request blocked." }, { status: 403 });
  }
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    return Response.json({ error: "Request too large." }, { status: 413 });
  }

  let payload: RpcCall | RpcCall[];
  try {
    payload = JSON.parse(text) as RpcCall | RpcCall[];
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const calls = Array.isArray(payload) ? payload : [payload];
  if (calls.length === 0 || calls.length > MAX_BATCH) {
    return Response.json({ error: "Invalid batch size." }, { status: 400 });
  }
  for (const call of calls) {
    if (typeof call?.method !== "string" || !ALLOWED_METHODS.has(call.method)) {
      return Response.json(
        { error: `RPC method not available through this endpoint: ${String(call?.method)}` },
        { status: 403 },
      );
    }
  }
  const client = clientKey(request);
  if (client && !allow("rpc", client, CALLS_PER_WINDOW, WINDOW_MS, calls.length)) {
    return Response.json(
      { error: "Too many requests. Slow down and try again in a few minutes." },
      { status: 429, headers: { "retry-after": "60" } },
    );
  }

  const upstream = await fetch(SERVER_RPC_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: text,
  });
  return new Response(upstream.body, {
    status: upstream.status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}
