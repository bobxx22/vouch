import "server-only";

import { randomBytes } from "node:crypto";

import {
  type Address,
  getBase58Encoder,
  getPublicKeyFromAddress,
  isAddress,
  type SignatureBytes,
  verifySignature,
} from "@solana/kit";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";

import { buildSignInMessage } from "@/lib/shared/siws";

import { query } from "./db";
import { APP_URL, sessionSecret } from "./env";

/**
 * Wallet sessions.
 *
 * 1. The browser asks for a nonce; the server returns it and also stores it in a signed,
 *    short-lived cookie.
 * 2. The wallet signs the sign-in message containing that nonce.
 * 3. The server rebuilds the message, verifies the ed25519 signature against the claimed
 *    address, records the nonce as used (a signed message opens exactly one session) and
 *    issues an HTTP-only session cookie.
 *
 * A session only proves "this browser controls this wallet". Everything about money is
 * verified on-chain and never trusts the session.
 */

const SESSION_COOKIE = "vouch_session";
const NONCE_COOKIE = "vouch_nonce";
const SESSION_TTL_SECS = 7 * 24 * 60 * 60;
const NONCE_TTL_SECS = 10 * 60;
// Both cookies are signed with the same secret; the audience keeps one from standing in for
// the other, and the algorithm is pinned instead of taken from the token header.
const NONCE_AUDIENCE = "vouch:nonce";
const SESSION_AUDIENCE = "vouch:session";
const ALGORITHMS = ["HS256"];

const secureCookies = APP_URL.startsWith("https://");

export type SignInChallenge = {
  domain: string;
  uri: string;
  nonce: string;
  issuedAt: string;
};

function appDomain(): string {
  return new URL(APP_URL).host;
}

/** Starts a sign-in: remembers a fresh nonce in a signed cookie and returns the challenge. */
export async function issueChallenge(): Promise<SignInChallenge> {
  const challenge: SignInChallenge = {
    domain: appDomain(),
    uri: APP_URL,
    nonce: randomBytes(16).toString("hex"),
    issuedAt: new Date().toISOString(),
  };
  const token = await new SignJWT({ nonce: challenge.nonce, issuedAt: challenge.issuedAt })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(NONCE_AUDIENCE)
    .setExpirationTime(`${NONCE_TTL_SECS}s`)
    .sign(sessionSecret());
  (await cookies()).set(NONCE_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: secureCookies,
    path: "/",
    maxAge: NONCE_TTL_SECS,
  });
  return challenge;
}

/**
 * Finishes a sign-in. Returns the wallet address when the signature is valid for the pending
 * challenge, otherwise `undefined`.
 */
export async function completeSignIn(
  address: string,
  signatureBase58: string,
): Promise<Address | undefined> {
  if (!isAddress(address)) return undefined;
  const store = await cookies();
  const pending = store.get(NONCE_COOKIE)?.value;
  if (!pending) return undefined;

  let nonce: string;
  let issuedAt: string;
  try {
    const { payload } = await jwtVerify(pending, sessionSecret(), {
      algorithms: ALGORITHMS,
      audience: NONCE_AUDIENCE,
    });
    nonce = String(payload.nonce);
    issuedAt = String(payload.issuedAt);
  } catch {
    return undefined;
  }

  const message = buildSignInMessage({
    domain: appDomain(),
    address,
    uri: APP_URL,
    nonce,
    issuedAt,
  });

  let valid = false;
  try {
    const signature = getBase58Encoder().encode(signatureBase58) as SignatureBytes;
    const publicKey = await getPublicKeyFromAddress(address);
    valid = await verifySignature(publicKey, signature, new TextEncoder().encode(message));
  } catch {
    valid = false;
  }
  store.delete(NONCE_COOKIE);
  if (!valid) return undefined;

  // Deleting the cookie only asks the browser to forget the nonce. The server remembers it
  // too, so a captured cookie and signature cannot be exchanged for a second session.
  const claimed = await query<{ nonce: string }>(
    "insert into signin_nonces (nonce) values ($1) on conflict (nonce) do nothing returning nonce",
    [nonce],
  );
  if (claimed.length === 0) return undefined;
  // Nonces expire with their cookie; older rows are of no use.
  void query("delete from signin_nonces where used_at < now() - interval '1 day'").catch(
    () => undefined,
  );

  const session = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(address)
    .setAudience(SESSION_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECS}s`)
    .sign(sessionSecret());
  store.set(SESSION_COOKIE, session, {
    httpOnly: true,
    sameSite: "lax",
    secure: secureCookies,
    path: "/",
    maxAge: SESSION_TTL_SECS,
  });
  return address;
}

/** Wallet address of the signed-in user, if any. */
export async function getSessionWallet(): Promise<Address | undefined> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return undefined;
  try {
    const { payload } = await jwtVerify(token, sessionSecret(), {
      algorithms: ALGORITHMS,
      audience: SESSION_AUDIENCE,
    });
    return payload.sub && isAddress(payload.sub) ? payload.sub : undefined;
  } catch {
    return undefined;
  }
}

export async function clearSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}
