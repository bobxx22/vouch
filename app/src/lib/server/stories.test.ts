import { rmSync } from "node:fs";

import {
  generateKeyPair,
  getAddressFromPublicKey,
  getBase58Decoder,
  signBytes,
} from "@solana/kit";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * Story layers (stickers, captions on a video) are gated exactly like the story's media:
 * whoever may not open a story must not receive a single character of what lies on it.
 *
 * Real sign-in with keypairs, the real route handlers and an embedded database in a temporary
 * folder. Only the browser's cookie jar and the chain are stand-ins: support totals, posts
 * and usernames come from the maps below.
 */

const { jar, support, posts, usernames, dataDir } = vi.hoisted(() => {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const fs = require("node:fs") as typeof import("node:fs");
  const os = require("node:os") as typeof import("node:os");
  const nodePath = require("node:path") as typeof import("node:path");
  /* eslint-enable @typescript-eslint/no-require-imports */
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), "vouch-stories-"));
  process.env.LOCAL_DATA_DIR = dir;
  process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-test-secret";
  for (const name of [
    "DATABASE_URL",
    "NEXT_PUBLIC_SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_SECRET_KEY",
    "NEXT_PUBLIC_APP_URL",
    "VERCEL",
    "VERCEL_PROJECT_PRODUCTION_URL",
  ]) {
    delete process.env[name];
  }
  const values = new Map<string, string>();
  return {
    dataDir: dir,
    /** Lifetime support, keyed `creator:supporter`, in base units. */
    support: new Map<string, bigint>(),
    /** Post address -> creator. */
    posts: new Map<string, string>(),
    /** Username -> wallet. */
    usernames: new Map<string, string>(),
    jar: {
      values,
      get: (name: string) => (values.has(name) ? { name, value: values.get(name)! } : undefined),
      set: (name: string, value: string) => void values.set(name, value),
      delete: (name: string) => void values.delete(name),
    },
  };
});

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => jar }));
vi.mock("@/lib/server/chain", () => ({
  getSupportTotal: async (creator: string, supporter: string) =>
    support.get(`${creator}:${supporter}`) ?? 0n,
  getContribution: async () => undefined,
  getPost: async (address: string) =>
    posts.has(address) ? { address, post: { creator: posts.get(address) } } : undefined,
  resolveUsername: async (name: string) => usernames.get(name),
  listProfiles: async () => new Map(),
  getProfile: async () => undefined,
  invalidateChainCache: () => undefined,
}));

import { GET, POST } from "@/app/api/stories/route";
import { query } from "@/lib/server/db";
import { completeSignIn, issueChallenge } from "@/lib/server/session";
import { buildSignInMessage } from "@/lib/shared/siws";
import type { StoryOverlay } from "@/lib/shared/story-overlay";
import type { StoryDto, StoryTrayItem } from "@/lib/shared/types";

const SESSION_COOKIE = "vouch_session";
const ORIGIN = "http://localhost:3000";

type TestWallet = { address: string; keys: CryptoKeyPair };

async function newWallet(): Promise<TestWallet> {
  const keys = await generateKeyPair();
  return { keys, address: await getAddressFromPublicKey(keys.publicKey) };
}

async function signIn(wallet: TestWallet): Promise<string> {
  jar.values.clear();
  const challenge = await issueChallenge();
  const message = buildSignInMessage({ ...challenge, address: wallet.address });
  const signature = await signBytes(wallet.keys.privateKey, new TextEncoder().encode(message));
  expect(await completeSignIn(wallet.address, getBase58Decoder().decode(signature))).toBe(
    wallet.address,
  );
  return jar.values.get(SESSION_COOKIE)!;
}

function browseAs(token: string | null): void {
  jar.values.clear();
  if (token) jar.set(SESSION_COOKIE, token);
}

const headers = { "x-forwarded-host": "localhost:3000" };

async function list(creator: string): Promise<{ raw: string; stories: StoryDto[] }> {
  const response = await GET(new Request(`${ORIGIN}/api/stories?creator=${creator}`, { headers }));
  expect(response.status).toBe(200);
  const raw = await response.text();
  return { raw, stories: (JSON.parse(raw) as { stories: StoryDto[] }).stories };
}

async function create(body: unknown): Promise<Response> {
  return POST(
    new Request(`${ORIGIN}/api/stories`, {
      method: "POST",
      headers: { ...headers, origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

async function addMedia(owner: string, name: string, contentType: string): Promise<string> {
  const key = `${owner}/${name}`;
  await query(
    "insert into media (key, owner, content_type, size_bytes, visibility) values ($1, $2, $3, $4, 'private')",
    [key, owner, contentType, 1024],
  );
  return key;
}

// Words that only exist on the gated story's layers and alt text: none of them may reach a
// viewer who cannot open it, in any field.
const SECRET_CAPTION = "SECRET-CAPTION-7f3a";
const SECRET_PATH = "secret-path-91c2";
const SECRET_ALT = "SECRET-ALT-55de";
const MENTIONED = "hidden_friend";

// Post addresses only have to be valid addresses: the chain is a stand-in here.
let OWN_POST: string;
let OTHER_POST: string;

const layer = { x: 0.5, y: 0.5, scale: 1, rotation: 0 };

function gatedOverlay(): StoryOverlay {
  return {
    v: 1,
    frame: { scale: 1.2, x: 0.05, y: -0.1 },
    layers: [
      {
        ...layer,
        id: "t1",
        type: "text",
        text: SECRET_CAPTION,
        font: "sans",
        color: "#ffffff",
        align: "center",
        backing: "soft",
      },
      { ...layer, id: "l1", type: "link", url: `https://example.org/${SECRET_PATH}` },
      { ...layer, id: "m1", type: "mention", username: MENTIONED },
      { ...layer, id: "d1", type: "donate", post: OWN_POST },
      { ...layer, id: "s1", type: "supporters" },
      { ...layer, id: "e1", type: "emoji", emoji: "🔥" },
      { ...layer, id: "c1", type: "clock", style: "time", ts: 1_795_800_000 },
    ],
  };
}

let creator: TestWallet;
let fan: TestWallet;
let stranger: TestWallet;
let creatorSession: string;
let fanSession: string;
let strangerSession: string;
let videoKey: string;
let imageKey: string;

beforeAll(async () => {
  [creator, fan, stranger] = await Promise.all([newWallet(), newWallet(), newWallet()]);
  [OWN_POST, OTHER_POST] = (await Promise.all([newWallet(), newWallet()])).map(
    (wallet) => wallet.address,
  );
  posts.set(OWN_POST, creator.address);
  posts.set(OTHER_POST, stranger.address);
  usernames.set(MENTIONED, stranger.address);
  // The fan has given $10 in total, the stranger $1.
  support.set(`${creator.address}:${fan.address}`, 10_000_000n);
  support.set(`${creator.address}:${stranger.address}`, 1_000_000n);
  videoKey = await addMedia(creator.address, "story.mp4", "video/mp4");
  imageKey = await addMedia(creator.address, "story.jpg", "image/jpeg");
  creatorSession = await signIn(creator);
  fanSession = await signIn(fan);
  strangerSession = await signIn(stranger);
}, 60_000);

afterAll(() => {
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 3 });
});

describe("a supporters-only video story with layers", () => {
  it("is created by its creator", async () => {
    browseAs(creatorSession);
    const response = await create({
      kind: "video",
      mediaKey: videoKey,
      preview: "data:image/jpeg;base64,AAAA",
      body: SECRET_ALT,
      access: "supporters",
      minSupport: "5000000",
      overlay: gatedOverlay(),
    });
    expect(response.status, await response.clone().text()).toBe(200);
  });

  it.each([
    ["nobody signed in", () => null],
    ["a viewer below the threshold", () => strangerSession],
  ])("gives %s nothing of its layers, media or words", async (_, session) => {
    browseAs(session());
    const { raw, stories } = await list(creator.address);
    expect(stories).toHaveLength(1);
    const [story] = stories;
    expect(story!.unlocked).toBe(false);
    expect(story!.overlay).toBeNull();
    expect(story!.mediaUrl).toBeNull();
    expect(story!.body).toBeNull();
    // Not hidden somewhere else in the answer either.
    for (const secret of [SECRET_CAPTION, SECRET_PATH, SECRET_ALT, MENTIONED, OWN_POST, "example.org"]) {
      expect(raw).not.toContain(secret);
    }
    // The blurred preview is what locked viewers get instead.
    expect(story!.preview).toBe("data:image/jpeg;base64,AAAA");
  });

  it("opens with every layer for a supporter above the threshold", async () => {
    browseAs(fanSession);
    const { stories } = await list(creator.address);
    const [story] = stories;
    expect(story!.unlocked).toBe(true);
    expect(story!.mediaUrl).toBeTruthy();
    expect(story!.body).toBe(SECRET_ALT);
    expect(story!.overlay).toEqual(gatedOverlay());
  });

  it("opens for its creator", async () => {
    browseAs(creatorSession);
    const { stories } = await list(creator.address);
    expect(stories[0]!.overlay?.layers).toHaveLength(7);
  });

  it("leaves nothing of the layers in the story tray", async () => {
    browseAs(strangerSession);
    const response = await GET(new Request(`${ORIGIN}/api/stories`, { headers }));
    const raw = await response.text();
    const { tray } = JSON.parse(raw) as { tray: StoryTrayItem[] };
    expect(tray.some((item) => item.author.wallet === creator.address && item.hasLocked)).toBe(true);
    for (const secret of [SECRET_CAPTION, SECRET_PATH, SECRET_ALT, MENTIONED]) {
      expect(raw).not.toContain(secret);
    }
  });

  it("drops stored layers that no longer pass the schema instead of passing them on", async () => {
    await query("update stories set overlay = $1::jsonb where creator = $2", [
      JSON.stringify({ v: 1, layers: [{ type: "script", src: "javascript:alert(1)" }] }),
      creator.address,
    ]);
    browseAs(fanSession);
    const { raw, stories } = await list(creator.address);
    expect(stories[0]!.overlay).toBeNull();
    expect(raw).not.toContain("javascript:");
  });
});

describe("what the API accepts as layers", () => {
  const sticker = (overrides: Record<string, unknown>) => ({
    kind: "image",
    mediaKey: imageKey,
    access: "public",
    overlay: { v: 1, layers: [{ ...layer, id: "x", ...overrides }] },
  });

  it("takes a picture with stickers only", async () => {
    browseAs(creatorSession);
    expect((await create(sticker({ type: "donate", post: OWN_POST }))).status).toBe(200);
    expect((await create(sticker({ type: "link", url: "https://vouch.example/about" }))).status).toBe(200);
  });

  it.each([
    ["text drawn on a picture belongs in the picture", { type: "text", text: "hi", font: "sans", color: "#ffffff", align: "center", backing: "none" }],
    ["a donate sticker for someone else's post", { type: "donate", post: OTHER_POST }],
    ["a mention of a name nobody holds", { type: "mention", username: "nobody_here" }],
    ["a script link", { type: "link", url: "javascript:alert(document.cookie)" }],
    ["a data link", { type: "link", url: "data:text/html,<script>alert(1)</script>" }],
    ["a position far outside the frame", { type: "supporters", x: 40 }],
    ["an absurd scale", { type: "supporters", scale: 1e9 }],
    ["an unknown kind of layer", { type: "iframe", src: "https://example.org" }],
  ])("refuses %s", async (_, overrides) => {
    browseAs(creatorSession);
    expect((await create(sticker(overrides))).status).toBe(400);
  });

  it("refuses colours outside the palette, words over the limit and too many layers", async () => {
    browseAs(creatorSession);
    const text = (fields: Record<string, unknown>) => ({
      kind: "video",
      mediaKey: videoKey,
      access: "public",
      overlay: {
        v: 1,
        layers: [
          { ...layer, id: "t", type: "text", text: "hi", font: "sans", color: "#ffffff", align: "center", backing: "none", ...fields },
        ],
      },
    });
    expect((await create(text({}))).status).toBe(200);
    expect((await create(text({ color: "red" }))).status).toBe(400);
    expect((await create(text({ text: "x".repeat(281) }))).status).toBe(400);
    expect((await create(text({ font: "comic" }))).status).toBe(400);
    const many = {
      kind: "video",
      mediaKey: videoKey,
      access: "public",
      overlay: {
        v: 1,
        layers: Array.from({ length: 25 }, (_, index) => ({ ...layer, id: `s${index}`, type: "supporters" })),
      },
    };
    expect((await create(many)).status).toBe(400);
  });

  it("refuses layers on a text story and a video file posing as a picture", async () => {
    browseAs(creatorSession);
    expect(
      (
        await create({
          kind: "text",
          body: "hello",
          access: "public",
          overlay: { v: 1, layers: [] },
        })
      ).status,
    ).toBe(400);
    expect((await create({ kind: "image", mediaKey: videoKey, access: "public" })).status).toBe(400);
  });

  it("refuses everything from someone who is not signed in", async () => {
    browseAs(null);
    expect((await create(sticker({ type: "supporters" }))).status).toBe(401);
  });
});
