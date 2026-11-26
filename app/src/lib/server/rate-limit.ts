import "server-only";

import { createHmac } from "node:crypto";

import { sessionSecret } from "./env";

/**
 * Small in-memory rate limiter for the endpoints that cost something upstream (the RPC proxy)
 * and a stable, non-reversible key for a caller.
 *
 * It lives in the server process, so on a serverless host every instance counts separately.
 * That is enough to stop one client from hammering an endpoint; limits that must hold across
 * instances (the faucet) are counted in the database instead.
 */

type Window = { resetAt: number; used: number };

const globalForLimits = globalThis as unknown as { __vouchLimits?: Map<string, Window> };
const windows = (globalForLimits.__vouchLimits ??= new Map<string, Window>());

const MAX_TRACKED = 20_000;

/**
 * Who is calling, as an opaque key: an HMAC of the client address, so raw IPs are neither
 * kept in memory longer than a request nor written to the database.
 * Returns `undefined` when there is no forwarded address (local development).
 */
export function clientKey(request: Request): string | undefined {
  const forwarded = request.headers.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() || request.headers.get("x-real-ip")?.trim();
  if (!ip) return undefined;
  return createHmac("sha256", sessionSecret()).update(`client:${ip}`).digest("base64url").slice(0, 22);
}

/**
 * Counts `cost` against `key` in a fixed window. Returns `false` once the limit is exceeded.
 */
export function allow(bucket: string, key: string, limit: number, windowMs: number, cost = 1): boolean {
  const now = Date.now();
  const id = `${bucket}:${key}`;
  let entry = windows.get(id);
  if (!entry || entry.resetAt <= now) {
    if (windows.size >= MAX_TRACKED) {
      for (const [name, window] of windows) if (window.resetAt <= now) windows.delete(name);
      // Still full of live windows: start over rather than grow without bound.
      if (windows.size >= MAX_TRACKED) windows.clear();
    }
    entry = { resetAt: now + windowMs, used: 0 };
    windows.set(id, entry);
  }
  entry.used += cost;
  return entry.used <= limit;
}
