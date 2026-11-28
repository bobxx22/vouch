import { rmSync } from "node:fs";

import { afterAll, describe, expect, it, vi } from "vitest";

/**
 * Pseudonyms of streamer mode against the real database code in a temporary folder. The
 * browser's cookie jar is the only stand-in; two jars play two different browsers.
 */

const { jar, dataDir } = vi.hoisted(() => {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const fs = require("node:fs") as typeof import("node:fs");
  const os = require("node:os") as typeof import("node:os");
  const nodePath = require("node:path") as typeof import("node:path");
  /* eslint-enable @typescript-eslint/no-require-imports */
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), "vouch-streamer-"));
  process.env.LOCAL_DATA_DIR = dir;
  process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-test-secret";
  for (const name of ["DATABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "VERCEL"]) {
    delete process.env[name];
  }
  const values = new Map<string, string>();
  return {
    dataDir: dir,
    jar: {
      values,
      lastOptions: undefined as Record<string, unknown> | undefined,
      get: (name: string) => (values.has(name) ? { name, value: values.get(name)! } : undefined),
      set(name: string, value: string, options?: Record<string, unknown>) {
        values.set(name, value);
        this.lastOptions = options;
      },
      delete: (name: string) => void values.delete(name),
    },
  };
});

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => jar }));

import { ApiFailure } from "@/lib/server/api";
import { query } from "@/lib/server/db";
import {
  endStreamerSession,
  newPseudonym,
  pseudonymsFor,
  resolvePseudonym,
  startStreamerSession,
} from "@/lib/server/streamer";
import { PSEUDONYM_LENGTH, PSEUDONYM_PATTERN } from "@/lib/shared/streamer";

const COOKIE = "vouch_streamer";
const POST = "5CgUMP82rEf3ymQPLdfb7o2MN18m35xaj1K8RagQBhea";
const WALLET = "HQgN6cXPd7zmyKWhBSD5KBn3kwFq8BEbWeX2EpD5YeiA";
const TARGETS = ["/u/nova", `/p/${POST}`, `/u/${WALLET}`];

const request = (url = "https://vouch.example/api/streamer/session") => new Request(url, { method: "POST" });

/** A browser is its cookie: switching jars switches browsers. */
function asBrowser(cookie: string | undefined): void {
  jar.values.clear();
  if (cookie) jar.values.set(COOKIE, cookie);
}

async function newBrowser(): Promise<string> {
  asBrowser(undefined);
  await startStreamerSession(request());
  return jar.values.get(COOKIE)!;
}

async function failureOf(promise: Promise<unknown>): Promise<number | undefined> {
  try {
    await promise;
    return undefined;
  } catch (error) {
    return error instanceof ApiFailure ? error.status : -1;
  }
}

afterAll(() => {
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 3 });
});

describe("tokens", () => {
  it("are 17 base62 characters, never repeat and use every character evenly", () => {
    const tokens = Array.from({ length: 20_000 }, newPseudonym);
    expect(new Set(tokens).size).toBe(tokens.length);
    for (const token of tokens.slice(0, 500)) expect(token).toMatch(PSEUDONYM_PATTERN);
    expect(PSEUDONYM_LENGTH * Math.log2(62)).toBeGreaterThan(96);

    // 340,000 characters over 62 symbols: about 5,484 each. Rejection sampling keeps every
    // count well inside +-6%; plain `byte % 62` would push the first eight about 3% higher.
    const counts = new Map<string, number>();
    for (const char of tokens.join("")) counts.set(char, (counts.get(char) ?? 0) + 1);
    expect(counts.size).toBe(62);
    const expected = (tokens.length * PSEUDONYM_LENGTH) / 62;
    for (const count of counts.values()) {
      expect(Math.abs(count - expected) / expected).toBeLessThan(0.06);
    }
  });
});

describe("a streamer session", () => {
  it("sets an HTTP-only, secure, same-site cookie with a random secret", async () => {
    const cookie = await newBrowser();
    expect(cookie).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(jar.lastOptions).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", path: "/" });
    // Plain http to localhost still gets Secure (browsers allow it there).
    asBrowser(undefined);
    await startStreamerSession(request("http://localhost:3000/api/streamer/session"));
    expect(jar.lastOptions).toMatchObject({ secure: true });
  });

  it("hands out pseudonyms that open their page in this browser only", async () => {
    const mine = await newBrowser();
    const links = await pseudonymsFor(TARGETS);
    expect(Object.keys(links).sort()).toEqual([...TARGETS].sort());
    for (const [target, token] of Object.entries(links)) {
      expect(token).toMatch(PSEUDONYM_PATTERN);
      expect(await resolvePseudonym(token)).toBe(target);
    }
    // The same page keeps its pseudonym for the rest of the session.
    expect(await pseudonymsFor([TARGETS[0]!])).toEqual({ [TARGETS[0]!]: links[TARGETS[0]!] });

    // Another browser, no browser at all, or a token that never existed: the same nothing.
    const token = links["/u/nova"]!;
    await newBrowser();
    expect(await resolvePseudonym(token)).toBeNull();
    asBrowser(undefined);
    expect(await resolvePseudonym(token)).toBeNull();
    asBrowser(mine);
    expect(await resolvePseudonym(newPseudonym())).toBeNull();
    expect(await resolvePseudonym("../../etc/passwd")).toBeNull();
    expect(await resolvePseudonym(token)).toBe("/u/nova");
  });

  it("gives the same page a different token in another browser, unrelated to the page", async () => {
    await newBrowser();
    const first = await pseudonymsFor(TARGETS);
    await newBrowser();
    const second = await pseudonymsFor(TARGETS);
    for (const target of TARGETS) {
      expect(first[target]).not.toBe(second[target]);
      const token = first[target]!.toLowerCase();
      // Nothing of the page's name or address shows up in its token.
      for (let start = 3; start + 4 <= target.length; start++) {
        expect(token).not.toContain(target.slice(start, start + 4).toLowerCase());
      }
    }
  });

  it("stops working when it expires", async () => {
    await newBrowser();
    const { "/u/nova": token } = await pseudonymsFor(["/u/nova"]);
    await query("update streamer_links set expires_at = now() - interval '1 second' where token = $1", [token]);
    expect(await resolvePseudonym(token!)).toBeNull();
    // An expired page gets a fresh token on the next request.
    const again = await pseudonymsFor(["/u/nova"]);
    expect(again["/u/nova"]).not.toBe(token);
  });

  it("deletes every pseudonym when the mode is turned off, and starts over when turned on", async () => {
    const cookie = await newBrowser();
    const links = await pseudonymsFor(TARGETS);
    expect(await endStreamerSession()).toBe(TARGETS.length);
    expect(jar.values.has(COOKIE)).toBe(false);
    // Even with the old cookie put back, nothing resolves.
    asBrowser(cookie);
    for (const token of Object.values(links)) expect(await resolvePseudonym(token)).toBeNull();
    const rows = await query("select count(*) as total from streamer_links where token = any($1)", [
      Object.values(links),
    ]);
    expect(Number(rows[0]!.total)).toBe(0);

    // Turning it on again in the same browser makes a new secret: the old cookie is gone.
    await startStreamerSession(request());
    expect(jar.values.get(COOKIE)).not.toBe(cookie);
  });

  it("keeps only a hash of the secret", async () => {
    const cookie = await newBrowser();
    await pseudonymsFor(["/u/nova"]);
    const rows = await query("select * from streamer_links");
    expect(JSON.stringify(rows)).not.toContain(cookie);
  });

  it("refuses without a session, and refuses pages that are not profiles or posts", async () => {
    asBrowser(undefined);
    expect(await failureOf(pseudonymsFor(["/u/nova"]))).toBe(401);
    asBrowser("not-a-real-secret");
    expect(await failureOf(pseudonymsFor(["/u/nova"]))).toBe(401);
    await newBrowser();
    for (const target of ["/create", "/u/nova?tab=x", "https://evil.example/u/nova", "/p/../u/nova", "/u/NOVA", "/s/abc"]) {
      expect(await failureOf(pseudonymsFor([target]))).toBe(400);
    }
    expect(await failureOf(pseudonymsFor(Array.from({ length: 201 }, (_, i) => `/u/user${i}`)))).toBe(400);
  });
});
