/**
 * Streamer mode, the parts both sides agree on: which addresses may get a pseudonym, what a
 * pseudonym looks like, and the patterns that give an account away on screen.
 *
 * Streamer mode is purely visual. It changes what this browser shows and the address bar,
 * never what the server stores or answers.
 *
 * No browser or server imports: the API, the client and the tests share it.
 */

/** Pseudonyms are this many base62 characters: log2(62) * 17 = 101 bits of randomness. */
export const PSEUDONYM_LENGTH = 17;
export const PSEUDONYM_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
export const PSEUDONYM_PATTERN = new RegExp(`^[0-9A-Za-z]{${PSEUDONYM_LENGTH}}$`);

/** How long a pseudonym works at most. Turning the mode off ends all of them at once. */
export const PSEUDONYM_TTL_SECS = 24 * 60 * 60;

/** Targets one request may ask pseudonyms for (one screen's worth of links). */
export const PSEUDONYMS_PER_REQUEST = 200;

const BASE58 = "[1-9A-HJ-NP-Za-km-z]{32,44}";

/**
 * Pages that name an account and therefore get a pseudonym: a profile by @username or by
 * wallet, and a post by its address. Nothing else, and never a query string.
 */
const TARGET = new RegExp(`^/(u/(?:[a-z0-9_]{3,20}|${BASE58})|p/${BASE58})$`);

export function isPseudonymTarget(path: string): boolean {
  return TARGET.test(path);
}

/** The page a link goes to, without its fragment ("/p/X#comments" -> "/p/X", "#comments"). */
export function splitHash(href: string): { path: string; hash: string } {
  const index = href.indexOf("#");
  return index === -1 ? { path: href, hash: "" } : { path: href.slice(0, index), hash: href.slice(index) };
}

// ---------------------------------------------------------------------------
// What gives an account away
// ---------------------------------------------------------------------------

export const MASK = "•••";

const ADDRESS_IN_TEXT = new RegExp(`(?<![1-9A-HJ-NP-Za-km-z])${BASE58}(?![1-9A-HJ-NP-Za-km-z])`, "g");
const HANDLE_IN_TEXT = /(?<![\w@])@[A-Za-z0-9_]{3,20}\b/g;
/**
 * "$5", "$1,250.50", "$1 250", "$1,2 млрд", "$12K": a dollar sign with a figure after it. A space
 * counts only between digits (it also covers the no-break spaces that group Russian digits).
 */
const AMOUNT_IN_TEXT =
  /\$\s?\d(?:[\d.,]|\s(?=\d))*(?:\s?(?:K|M|B|тыс\.|млн|млрд)(?![A-Za-zА-Яа-яЁё]))?/g;
const SOL_IN_TEXT = /\b\d+(?:[.,]\d+)?\s?SOL\b/g;

/**
 * Free text (a title, a description, a comment, a bio) with what could identify an account
 * replaced: wallet addresses, @handles and amounts that could be matched to a transaction.
 */
export function maskText(text: string): string {
  return text
    .replace(ADDRESS_IN_TEXT, MASK)
    .replace(HANDLE_IN_TEXT, `@${MASK}`)
    .replace(AMOUNT_IN_TEXT, `$${MASK}`)
    .replace(SOL_IN_TEXT, `${MASK} SOL`);
}

export type Leak = { kind: "address" | "handle" | "amount" | "sol" | "profile-link"; match: string };

/**
 * Everything in a string that streamer mode should have hidden. Addresses that belong to
 * everyone (the program, the token) are passed in `allowed`.
 */
export function findLeaks(value: string, allowed: readonly string[] = []): Leak[] {
  const leaks: Leak[] = [];
  for (const match of value.matchAll(ADDRESS_IN_TEXT)) {
    if (!allowed.includes(match[0])) leaks.push({ kind: "address", match: match[0] });
  }
  for (const match of value.matchAll(HANDLE_IN_TEXT)) leaks.push({ kind: "handle", match: match[0] });
  for (const match of value.matchAll(AMOUNT_IN_TEXT)) leaks.push({ kind: "amount", match: match[0].trim() });
  for (const match of value.matchAll(SOL_IN_TEXT)) leaks.push({ kind: "sol", match: match[0] });
  for (const match of value.matchAll(/\/(?:u|p)\/[A-Za-z0-9_]{3,44}/g)) {
    if (match[0] !== "/u/me") leaks.push({ kind: "profile-link", match: match[0] });
  }
  return leaks;
}
