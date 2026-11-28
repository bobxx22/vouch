import { rmSync } from "node:fs";

import { generateKeyPair, getAddressFromPublicKey } from "@solana/kit";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * Search through the real route handlers and an embedded database in a temporary folder.
 * The chain is a stand-in: posts and on-chain usernames come from the maps below.
 */

const { chain, jar, dataDir } = vi.hoisted(() => {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const fs = require("node:fs") as typeof import("node:fs");
  const os = require("node:os") as typeof import("node:os");
  const nodePath = require("node:path") as typeof import("node:path");
  /* eslint-enable @typescript-eslint/no-require-imports */
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), "vouch-search-"));
  process.env.LOCAL_DATA_DIR = dir;
  process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-test-secret";
  for (const name of ["DATABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY", "VERCEL"]) {
    delete process.env[name];
  }
  return {
    dataDir: dir,
    chain: {
      posts: [] as { address: string; data: Record<string, unknown> }[],
      profiles: new Map<string, { username: string; authority: string }>(),
    },
    jar: { get: () => undefined, set: () => undefined, delete: () => undefined },
  };
});

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => jar }));
vi.mock("@/lib/server/chain", () => ({
  listPosts: async () => chain.posts,
  listAuctions: async () => new Map(),
  listProfiles: async () => chain.profiles,
  getProfile: async () => undefined,
  invalidateChainCache: () => undefined,
}));

import { GET as feed } from "@/app/api/feed/route";
import { GET as people } from "@/app/api/search/people/route";
import { PostKind, PostStatus } from "@/generated/vouch";
import { query } from "@/lib/server/db";
import { saveContent } from "@/lib/server/posts";
import { MIGRATIONS } from "@/lib/server/schema";
import { toHex } from "@/lib/shared/content";
import type { FeedPageDto, PersonDto } from "@/lib/shared/types";

const NOW = BigInt(Math.floor(Date.now() / 1000));
const headers = { "x-forwarded-host": "localhost:3000" };

let creator: string;
const wallets: string[] = [];

async function newAddress(): Promise<string> {
  const keys = await generateKeyPair();
  return getAddressFromPublicKey(keys.publicKey);
}

/** An open post as the program stores it, with every field the feed reads. */
function post(index: number, title: string, kind: PostKind, address: string) {
  const contentHash = new Uint8Array(32).fill(index);
  return {
    address,
    data: {
      creator,
      id: BigInt(index),
      kind,
      status: PostStatus.Active,
      fundingMode: 0,
      goalAmount: 100_000_000n,
      raisedAmount: 0n,
      claimedAmount: 0n,
      refundedAmount: 0n,
      supporterCount: 0,
      createdTs: NOW - BigInt(index),
      deadlineTs: NOW + 86_400n,
      title,
      contentHash,
      bondAmount: 0n,
      deliverByTs: 0n,
      reviewSecs: 0n,
      reviewDeadlineTs: 0n,
      proofHash: new Uint8Array(32),
      proofTs: 0n,
      approveAmount: 0n,
      disputedBy: "11111111111111111111111111111111",
      disputeTs: 0n,
      bondSlashed: false,
      bondReturned: false,
      outcomeRecorded: false,
      spinRequestedTs: 0n,
      lastSpinTs: 0n,
    },
  };
}

const POSTS: { title: string; description: string; kind: PostKind }[] = [
  { title: "Vet bill for my dog", description: "Biscuit swallowed a sock.", kind: PostKind.Ask },
  { title: "Операция для Собаки", description: "Срочно, до пятницы.", kind: PostKind.Ask },
  { title: "Ёлка для приюта", description: "Новогодний праздник.", kind: PostKind.Promise },
  { title: "Studio monitors", description: "Мониторы для студии, скидка 50% до пятницы", kind: PostKind.Ask },
  { title: "Side project", description: "my_name is on the domain", kind: PostKind.Auction },
  { title: "Which game next?", description: "Axb is not a game.", kind: PostKind.Auction },
];

async function search(params: Record<string, string>): Promise<{ status: number; titles: string[] }> {
  const url = new URL("http://localhost:3000/api/feed");
  for (const [key, value] of Object.entries({ limit: "50", ...params })) url.searchParams.set(key, value);
  const response = await feed(new Request(url, { headers }));
  if (response.status !== 200) return { status: response.status, titles: [] };
  const body = (await response.json()) as FeedPageDto;
  return { status: 200, titles: body.posts.map((entry) => entry.title).sort() };
}

async function findPeople(q: string): Promise<{ status: number; usernames: (string | null)[] }> {
  const url = new URL("http://localhost:3000/api/search/people");
  url.searchParams.set("q", q);
  const response = await people(new Request(url, { headers }));
  if (response.status !== 200) return { status: response.status, usernames: [] };
  const body = (await response.json()) as { people: PersonDto[] };
  return { status: 200, usernames: body.people.map((person) => person.username) };
}

beforeAll(async () => {
  creator = await newAddress();
  for (let i = 0; i < 4; i++) wallets.push(await newAddress());
  for (const [index, entry] of POSTS.entries()) {
    const data = post(index + 1, entry.title, entry.kind, await newAddress());
    chain.posts.push(data);
    await saveContent(creator, toHex(data.data.contentHash as Uint8Array), {
      description: entry.description,
      media: [],
    });
  }
  // People: two with a profile row (display names), one only on-chain.
  const [nova, lena, sam] = wallets as [string, string, string];
  chain.profiles.set(nova, { username: "nova", authority: nova });
  chain.profiles.set(lena, { username: "lena", authority: lena });
  chain.profiles.set(sam, { username: "sam_dev", authority: sam });
  chain.profiles.set(creator, { username: "novalike", authority: creator });
  await query(
    `insert into profiles (wallet, username, display_name, search_text) values
       ($1, 'nova', 'Nova Stream', 'nova nova stream'),
       ($2, 'lena', 'Лена Музыка', 'lena лена музыка')`,
    [nova, lena],
  );
}, 60_000);

afterAll(() => {
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 3 });
});

describe("searching posts", () => {
  it("finds titles in any case, in Latin and in Cyrillic", async () => {
    expect((await search({ q: "VET" })).titles).toEqual(["Vet bill for my dog"]);
    expect((await search({ q: "собак" })).titles).toEqual(["Операция для Собаки"]);
  });

  it("treats е and ё as the same letter", async () => {
    expect((await search({ q: "елка" })).titles).toEqual(["Ёлка для приюта"]);
    expect((await search({ q: "ЁЛКА" })).titles).toEqual(["Ёлка для приюта"]);
  });

  it("finds descriptions too", async () => {
    expect((await search({ q: "мониторы" })).titles).toEqual(["Studio monitors"]);
    expect((await search({ q: "пятницы" })).titles).toEqual(["Studio monitors", "Операция для Собаки"]);
  });

  it("takes % and _ literally instead of as wildcards", async () => {
    expect((await search({ q: "50%" })).titles).toEqual(["Studio monitors"]);
    expect((await search({ q: "%" })).titles).toEqual(["Studio monitors"]);
    expect((await search({ q: "_" })).titles).toEqual(["Side project"]);
    // "a_b" would match "Axb" if the underscore were a wildcard.
    expect((await search({ q: "a_b" })).titles).toEqual([]);
  });

  it("combines with the kind filter", async () => {
    expect((await search({ q: "game", kind: "auction" })).titles).toEqual(["Which game next?"]);
    expect((await search({ q: "game", kind: "ask" })).titles).toEqual([]);
  });

  it("returns everything for an empty or blank query", async () => {
    expect((await search({ q: "" })).titles).toHaveLength(POSTS.length);
    expect((await search({ q: "   " })).titles).toHaveLength(POSTS.length);
  });

  it("keeps SQL out of the query", async () => {
    const result = await search({ q: "'; drop table post_content; --" });
    expect(result).toEqual({ status: 200, titles: [] });
    expect(await query("select count(*) as total from post_content")).toEqual([{ total: POSTS.length }]);
  });

  it("refuses queries over 64 characters and accepts 64", async () => {
    expect((await search({ q: "я".repeat(65) })).status).toBe(400);
    expect((await search({ q: "я".repeat(64) })).status).toBe(200);
  });
});

describe("searching people", () => {
  it("finds @usernames in any case, exact matches first", async () => {
    expect((await findPeople("@NOV")).usernames).toEqual(["nova", "novalike"]);
    expect((await findPeople("nova")).usernames[0]).toBe("nova");
  });

  it("finds display names, Cyrillic included", async () => {
    expect((await findPeople("лена")).usernames).toEqual(["lena"]);
    expect((await findPeople("МУЗЫКА")).usernames).toEqual(["lena"]);
    expect((await findPeople("stream")).usernames).toEqual(["nova"]);
  });

  it("finds names that exist only on-chain, and takes _ literally", async () => {
    expect((await findPeople("sam_")).usernames).toEqual(["sam_dev"]);
    expect((await findPeople("_")).usernames).toEqual(["sam_dev"]);
    expect((await findPeople("%")).usernames).toEqual([]);
  });

  it("returns nobody for an empty query and refuses a long one", async () => {
    expect((await findPeople("  ")).usernames).toEqual([]);
    expect((await findPeople("x".repeat(65))).status).toBe(400);
  });
});

describe("the search migration", () => {
  it("fills the folded text of rows written before it", async () => {
    await query("update post_content set search_text = null");
    await query("update profiles set search_text = null");
    const migration = MIGRATIONS.find((entry) => entry.id === "2026-11-28-search-text")!;
    await migration.backfill!((text, params = []) => query(text, params));
    expect((await search({ q: "мониторы" })).titles).toEqual(["Studio monitors"]);
    expect((await findPeople("музыка")).usernames).toEqual(["lena"]);
  });
});
