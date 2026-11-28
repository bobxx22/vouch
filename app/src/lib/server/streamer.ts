import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { cookies } from "next/headers";

import {
  isPseudonymTarget,
  PSEUDONYM_ALPHABET,
  PSEUDONYM_LENGTH,
  PSEUDONYM_PATTERN,
  PSEUDONYM_TTL_SECS,
  PSEUDONYMS_PER_REQUEST,
} from "@/lib/shared/streamer";

import { fail } from "./api";
import { query, queryOne } from "./db";

/**
 * Pseudonyms for the address bar in streamer mode.
 *
 * While the mode is on, links to profiles and posts point to `/s/<token>`: a random token with
 * no relation to the page it stands for. The server keeps `token -> page` and binds every token
 * to a secret that only this browser holds, in an HTTP-only cookie; the database keeps the
 * secret's hash, never the secret. A token therefore opens its page only in the browser that
 * asked for it, and only until it expires or the mode is turned off, which deletes them all.
 *
 * A token that does not open (unknown, expired, another browser's, no cookie at all) gets one
 * and the same neutral page, so a link seen on a stream tells nobody anything.
 */

const COOKIE = "vouch_streamer";
const SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/;
/** One browser's pseudonyms, all screens of one streaming day together. */
const MAX_PSEUDONYMS = 5_000;

/** A random token: rejection sampling, so every character of the alphabet is equally likely. */
export function newPseudonym(): string {
  let token = "";
  while (token.length < PSEUDONYM_LENGTH) {
    for (const byte of randomBytes(PSEUDONYM_LENGTH * 2)) {
      // 248 = 62 * 4: bytes at or above it would favour the first characters.
      if (byte >= 248) continue;
      token += PSEUDONYM_ALPHABET[byte % 62];
      if (token.length === PSEUDONYM_LENGTH) break;
    }
  }
  return token;
}

function hashSecret(secret: string): string {
  return createHash("sha256").update(`vouch:streamer:${secret}`).digest("hex");
}

/**
 * `Secure` everywhere the browser allows it: over https, and on localhost (which browsers
 * treat as secure). Plain http to a LAN address (a phone testing the dev server) cannot keep
 * a secure cookie at all, so there it is left off.
 */
function secureFor(request: Request): boolean {
  const url = new URL(request.url);
  const forwarded = request.headers.get("x-forwarded-proto");
  if (url.protocol === "https:" || forwarded === "https") return true;
  return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(url.hostname);
}

async function currentSecret(): Promise<string | undefined> {
  const value = (await cookies()).get(COOKIE)?.value;
  return value && SECRET_PATTERN.test(value) ? value : undefined;
}

/** Turns the mode on for this browser: a new secret, so no earlier pseudonym works again. */
export async function startStreamerSession(request: Request): Promise<void> {
  const previous = await currentSecret();
  if (previous) await query("delete from streamer_links where secret_hash = $1", [hashSecret(previous)]);
  (await cookies()).set(COOKIE, randomBytes(32).toString("base64url"), {
    httpOnly: true,
    secure: secureFor(request),
    sameSite: "lax",
    path: "/",
    maxAge: PSEUDONYM_TTL_SECS,
  });
  // Expired pseudonyms of every browser go on the way.
  void query("delete from streamer_links where expires_at < now()").catch(() => undefined);
}

/** Turns the mode off: every pseudonym of this browser stops working, and the cookie goes. */
export async function endStreamerSession(): Promise<number> {
  const secret = await currentSecret();
  (await cookies()).delete(COOKIE);
  if (!secret) return 0;
  const rows = await query<{ token: string }>(
    "delete from streamer_links where secret_hash = $1 returning token",
    [hashSecret(secret)],
  );
  return rows.length;
}

/**
 * Pseudonyms for the pages one screen links to. A page that already has one in this browser
 * keeps it, so a link does not change under the pointer; everything else gets a new token.
 */
export async function pseudonymsFor(targets: string[]): Promise<Record<string, string>> {
  const secret = await currentSecret();
  if (!secret) fail(401, "Streamer mode is not on in this browser.");
  const unique = [...new Set(targets)];
  if (unique.length === 0) return {};
  if (unique.length > PSEUDONYMS_PER_REQUEST) fail(400, "Too many links at once.");
  if (!unique.every(isPseudonymTarget)) fail(400, "That page cannot get a pseudonym.");

  const secretHash = hashSecret(secret);
  const placeholders = unique.map((_, i) => `$${i + 2}`).join(", ");
  const existing = await query<{ token: string; target: string }>(
    `select token, target from streamer_links
     where secret_hash = $1 and expires_at > now() and target in (${placeholders})`,
    [secretHash, ...unique],
  );
  const links: Record<string, string> = {};
  for (const row of existing) links[row.target] = row.token;

  const missing = unique.filter((target) => !links[target]);
  if (missing.length > 0) {
    const held = await queryOne<{ total: number | string }>(
      "select count(*) as total from streamer_links where secret_hash = $1",
      [secretHash],
    );
    if (Number(held?.total ?? 0) + missing.length > MAX_PSEUDONYMS) {
      fail(429, "Too many links in streamer mode. Turn it off and on again.");
    }
  }
  for (const target of missing) {
    // A clash of two 101-bit tokens will not happen; the loop is there so it cannot matter.
    for (;;) {
      const token = newPseudonym();
      const inserted = await query<{ token: string }>(
        `insert into streamer_links (token, secret_hash, target, expires_at)
         values ($1, $2, $3, now() + make_interval(secs => $4))
         on conflict (token) do nothing returning token`,
        [token, secretHash, target, PSEUDONYM_TTL_SECS],
      );
      if (inserted.length === 1) {
        links[target] = token;
        break;
      }
    }
  }
  return links;
}

/**
 * The page behind a pseudonym, for the browser that holds its secret; `null` otherwise. The
 * same query runs whether there is a cookie or not, and every failure is the same `null`.
 */
export async function resolvePseudonym(token: string): Promise<string | null> {
  if (!PSEUDONYM_PATTERN.test(token)) return null;
  const secret = (await currentSecret()) ?? "";
  const row = await queryOne<{ target: string }>(
    "select target from streamer_links where token = $1 and secret_hash = $2 and expires_at > now()",
    [token, hashSecret(secret)],
  );
  return row && isPseudonymTarget(row.target) ? row.target : null;
}
