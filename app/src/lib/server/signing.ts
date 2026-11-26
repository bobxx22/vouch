import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { sessionSecret } from "./env";

/**
 * HMAC-signed, expiring links. Used for uploads and for private media (gated stories, proofs)
 * when files are stored on local disk; Supabase Storage has its own signed URLs.
 */

function hmac(payload: string): string {
  return createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
}

/** Query-string fragment `exp=...&sig=...` authorizing `scope` until `expiresInSecs` from now. */
export function signScope(scope: string, expiresInSecs: number): string {
  const exp = Math.floor(Date.now() / 1000) + expiresInSecs;
  return `exp=${exp}&sig=${hmac(`${scope}:${exp}`)}`;
}

export function verifyScope(scope: string, exp: string | null, sig: string | null): boolean {
  if (!exp || !sig) return false;
  const expiry = Number(exp);
  if (!Number.isFinite(expiry) || expiry < Date.now() / 1000) return false;
  const expected = Buffer.from(hmac(`${scope}:${expiry}`));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
