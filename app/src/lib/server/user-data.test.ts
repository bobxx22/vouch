import { existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  generateKeyPair,
  getAddressFromPublicKey,
  getBase58Decoder,
  signBytes,
} from "@solana/kit";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * "Download my data" and "Delete my data" end to end: real sign-in (a keypair signs the
 * sign-in message and the server verifies it), real route handlers, a real embedded database
 * and real files in a temporary folder. Only the browser's cookie jar and the chain lookup of
 * usernames are stand-ins.
 */

const SECRET = "test-secret-test-secret-test-secret-test-secret";

const { jar, usernames, dataDir } = vi.hoisted(() => {
  // Runs before any import below, so the server modules read this configuration: a throw-away
  // data folder, and no cloud database or storage whatever the developer's shell has set.
  /* eslint-disable @typescript-eslint/no-require-imports */
  const fs = require("node:fs") as typeof import("node:fs");
  const os = require("node:os") as typeof import("node:os");
  const nodePath = require("node:path") as typeof import("node:path");
  /* eslint-enable @typescript-eslint/no-require-imports */
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), "vouch-user-data-"));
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
    usernames: new Map<string, string>(),
    /** The browser's cookies, as `next/headers` exposes them to a route handler. */
    jar: {
      values,
      get: (name: string) =>
        values.has(name) ? { name, value: values.get(name)! } : undefined,
      set: (name: string, value: string) => void values.set(name, value),
      delete: (name: string) => void values.delete(name),
    },
  };
});

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => jar }));
vi.mock("@/lib/server/chain", () => ({
  getProfile: async (wallet: string) =>
    usernames.has(wallet) ? { username: usernames.get(wallet) } : undefined,
}));

import { DELETE, GET } from "@/app/api/me/data/route";
import { query } from "@/lib/server/db";
import { saveContent } from "@/lib/server/posts";
import { completeSignIn, issueChallenge } from "@/lib/server/session";
import { readLocalFile, writeLocalFile } from "@/lib/server/storage";
import { buildSignInMessage } from "@/lib/shared/siws";
import type { DeletionSummary, UserDataExport } from "@/lib/shared/user-data";

const SESSION_COOKIE = "vouch_session";
const ORIGIN = "http://localhost:3000";
const URL_PATH = `${ORIGIN}/api/me/data`;

type TestWallet = { address: string; keys: CryptoKeyPair };

async function newWallet(): Promise<TestWallet> {
  const keys = await generateKeyPair();
  return { keys, address: await getAddressFromPublicKey(keys.publicKey) };
}

/** Signs in the way the app does and returns the session cookie the server issued. */
async function signIn(wallet: TestWallet): Promise<string> {
  jar.values.clear();
  const challenge = await issueChallenge();
  const message = buildSignInMessage({ ...challenge, address: wallet.address });
  const signature = await signBytes(wallet.keys.privateKey, new TextEncoder().encode(message));
  const signedIn = await completeSignIn(wallet.address, getBase58Decoder().decode(signature));
  expect(signedIn).toBe(wallet.address);
  const token = jar.values.get(SESSION_COOKIE);
  expect(token).toBeTruthy();
  return token!;
}

/** Makes the next requests carry this session cookie (or none). */
function browseAs(token: string | null): void {
  jar.values.clear();
  if (token) jar.set(SESSION_COOKIE, token);
}

function exportRequest(headers: Record<string, string> = {}): Request {
  return new Request(URL_PATH, { headers: { "x-forwarded-host": "localhost:3000", ...headers } });
}

function deleteRequest(confirm: unknown, headers: Record<string, string> = {}): Request {
  return new Request(URL_PATH, {
    method: "DELETE",
    headers: {
      "x-forwarded-host": "localhost:3000",
      origin: ORIGIN,
      "content-type": "application/json",
      ...headers,
    },
    body: JSON.stringify({ confirm }),
  });
}

async function count(table: string, where: string, params: unknown[]): Promise<number> {
  const rows = await query<{ total: number | string }>(
    `select count(*) as total from ${table} where ${where}`,
    params,
  );
  return Number(rows[0]?.total ?? 0);
}

const BYTES = new Uint8Array([1, 2, 3, 4]);

async function addFile(owner: string, name: string, visibility: "public" | "private") {
  const key = `${owner}/${name}`;
  await query(
    "insert into media (key, owner, content_type, size_bytes, visibility) values ($1, $2, $3, $4, $5)",
    [key, owner, name.endsWith(".pdf") ? "application/pdf" : "image/png", BYTES.length, visibility],
  );
  await writeLocalFile(visibility, key, BYTES);
  return key;
}

async function fileExists(visibility: "public" | "private", key: string): Promise<boolean> {
  return (await readLocalFile(visibility, key)) !== undefined;
}

const POST_OF_ALICE = "PostOfAlice1111111111111111111111111111111";
const POST_OF_BOB = "PostOfBob11111111111111111111111111111111111";

let alice: TestWallet;
let bob: TestWallet;
let carol: TestWallet;
let aliceSession: string;
let bobSession: string;
let carolSession: string;
const files: Record<string, string> = {};

/** A small world: two creators who follow, like, comment on and watch each other. */
async function seed(): Promise<void> {
  for (const [wallet, name] of [
    [alice, "alice"],
    [bob, "bob"],
  ] as const) {
    usernames.set(wallet.address, name);
    files[`${name}Avatar`] = await addFile(wallet.address, "avatar.png", "public");
    files[`${name}Story`] = await addFile(wallet.address, "story.png", "private");
    await query(
      `insert into profiles (wallet, username, display_name, bio, avatar_key, links)
       values ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        wallet.address,
        name,
        `${name} display`,
        `${name} bio`,
        files[`${name}Avatar`],
        JSON.stringify([`https://example.com/${name}`]),
      ],
    );
    await query(
      `insert into stories (id, creator, kind, media_key, access, expires_at)
       values ($1, $2, 'image', $3, 'public', now() + interval '1 day')`,
      [`story-of-${name}`, wallet.address, files[`${name}Story`]],
    );
  }

  // Alice also has a post picture, a proof file and an upload she never used.
  files.alicePostPicture = await addFile(alice.address, "post.png", "public");
  files.aliceProof = await addFile(alice.address, "proof.pdf", "public");
  files.aliceUnused = await addFile(alice.address, "unused.png", "public");
  await saveContent(alice.address, "a".repeat(64), {
    description: "what alice promised",
    media: [{ key: files.alicePostPicture, kind: "image" }],
  });
  await query(
    "insert into proofs (post, creator, media_key, note, sha256) values ($1, $2, $3, $4, $5)",
    [POST_OF_ALICE, alice.address, files.aliceProof, "alice proof note", "b".repeat(64)],
  );
  await query(
    "insert into dispute_notes (post, supporter, reason, reason_hash) values ($1, $2, $3, $4)",
    [POST_OF_BOB, alice.address, "alice dispute reason", "c".repeat(64)],
  );
  await query("insert into faucet_grants (client, wallet, lamports) values ($1, $2, $3)", [
    "network-key-of-alice",
    alice.address,
    20_000_000,
  ]);

  await query("insert into follows (follower, followee) values ($1, $2), ($2, $1)", [
    alice.address,
    bob.address,
  ]);
  await query("insert into likes (wallet, post) values ($1, $2), ($3, $4)", [
    alice.address,
    POST_OF_BOB,
    bob.address,
    POST_OF_ALICE,
  ]);
  await query("insert into comments (post, wallet, body) values ($1, $2, $3), ($4, $5, $6)", [
    POST_OF_BOB,
    alice.address,
    "comment written by alice",
    POST_OF_ALICE,
    bob.address,
    "comment written by bob",
  ]);
  await query("insert into story_views (story_id, viewer) values ($1, $2), ($3, $4)", [
    "story-of-bob",
    alice.address,
    "story-of-alice",
    bob.address,
  ]);
}

beforeAll(async () => {
  [alice, bob, carol] = await Promise.all([newWallet(), newWallet(), newWallet()]);
  await seed();
  aliceSession = await signIn(alice);
  bobSession = await signIn(bob);
  carolSession = await signIn(carol);
}, 60_000);

afterAll(() => {
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 3 });
});

describe("GET /api/me/data", () => {
  it("refuses a visitor who is not signed in", async () => {
    browseAs(null);
    const response = await GET(exportRequest());
    expect(response.status).toBe(401);
  });

  it("refuses forged, foreign and expired session cookies", async () => {
    const secret = new TextEncoder().encode(SECRET);
    const sign = (claims: { audience: string; expires: string | number; key?: Uint8Array }) =>
      new SignJWT({})
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(alice.address)
        .setAudience(claims.audience)
        .setExpirationTime(claims.expires)
        .sign(claims.key ?? secret);
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

    const forged = [
      // Signed with a key that is not the server's.
      await sign({
        audience: "vouch:session",
        expires: "1h",
        key: new TextEncoder().encode("somebody-else-somebody-else-somebody-else"),
      }),
      // A sign-in nonce is signed with the same secret but is not a session.
      await sign({ audience: "vouch:nonce", expires: "1h" }),
      // Genuine once, expired since.
      await sign({ audience: "vouch:session", expires: Math.floor(Date.now() / 1000) - 60 }),
      // Not signed at all.
      `${encode({ alg: "none", typ: "JWT" })}.${encode({ sub: alice.address, aud: "vouch:session" })}.`,
      "not-a-token",
    ];
    for (const token of forged) {
      browseAs(token);
      const response = await GET(exportRequest());
      expect(response.status).toBe(401);
    }
  });

  it("refuses to answer a request that another site triggered", async () => {
    browseAs(aliceSession);
    const response = await GET(exportRequest({ "sec-fetch-site": "cross-site" }));
    expect(response.status).toBe(403);
  });

  it("returns everything stored about the signed-in wallet as a file", async () => {
    browseAs(aliceSession);
    const response = await GET(exportRequest({ "sec-fetch-site": "same-origin" }));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toMatch(/^attachment; filename="vouch-data-/);
    expect(response.headers.get("cache-control")).toBe("no-store");

    const data = (await response.json()) as UserDataExport;
    expect(data.wallet).toBe(alice.address);
    expect(data.profile).toMatchObject({
      username: "alice",
      displayName: "alice display",
      bio: "alice bio",
      avatarKey: files.aliceAvatar,
      links: ["https://example.com/alice"],
    });
    expect(data.following.map((row) => row.wallet)).toEqual([bob.address]);
    expect(data.followers.map((row) => row.wallet)).toEqual([bob.address]);
    expect(data.likes.map((row) => row.post)).toEqual([POST_OF_BOB]);
    expect(data.comments.map((row) => row.body)).toEqual(["comment written by alice"]);
    expect(data.stories.map((row) => row.id)).toEqual(["story-of-alice"]);
    expect(data.storyViews.map((row) => row.story)).toEqual(["story-of-bob"]);
    expect(data.files.map((row) => row.key).sort()).toEqual(
      [
        files.aliceAvatar,
        files.aliceStory,
        files.alicePostPicture,
        files.aliceProof,
        files.aliceUnused,
      ].sort(),
    );
    expect(data.posts).toHaveLength(1);
    expect(data.posts[0]?.content).toMatchObject({ description: "what alice promised" });
    expect(data.proofs.map((row) => row.note)).toEqual(["alice proof note"]);
    expect(data.disputeNotes.map((row) => row.reason)).toEqual(["alice dispute reason"]);
    expect(data.faucetGrants).toMatchObject([{ lamports: "20000000" }]);

    // Private files come with a link that expires; public ones with their lasting address.
    const story = data.files.find((row) => row.key === files.aliceStory);
    expect(story?.url).toContain("sig=");
    expect(story?.urlExpiresAt).not.toBeNull();
    expect(data.files.find((row) => row.key === files.aliceAvatar)?.urlExpiresAt).toBeNull();
  });

  it("contains nothing that belongs to somebody else", async () => {
    browseAs(aliceSession);
    const text = await (await GET(exportRequest())).text();
    for (const foreign of [
      "comment written by bob",
      "bob bio",
      "bob display",
      files.bobAvatar,
      files.bobStory,
    ]) {
      expect(text).not.toContain(foreign);
    }
  });

  it("gives each session its own data", async () => {
    browseAs(bobSession);
    const data = (await (await GET(exportRequest())).json()) as UserDataExport;
    expect(data.wallet).toBe(bob.address);
    expect(data.comments.map((row) => row.body)).toEqual(["comment written by bob"]);
    expect(data.posts).toEqual([]);
  });

  it("is empty for a wallet the database has never seen", async () => {
    browseAs(carolSession);
    const data = (await (await GET(exportRequest())).json()) as UserDataExport;
    expect(data.wallet).toBe(carol.address);
    expect(data.profile).toBeNull();
    for (const key of ["following", "followers", "likes", "comments", "stories", "files"] as const) {
      expect(data[key]).toEqual([]);
    }
  });
});

describe("DELETE /api/me/data", () => {
  const aliceRows = () => count("comments", "wallet = $1", [alice.address]);

  it("refuses a visitor who is not signed in", async () => {
    browseAs(null);
    const response = await DELETE(deleteRequest("@alice"));
    expect(response.status).toBe(401);
    expect(await aliceRows()).toBe(1);
  });

  it("refuses a request sent from another site, even with a valid session", async () => {
    browseAs(aliceSession);
    for (const origin of ["https://evil.example", "null"]) {
      const response = await DELETE(deleteRequest("@alice", { origin }));
      expect(response.status).toBe(403);
    }
    expect(await aliceRows()).toBe(1);
  });

  it("refuses without the typed confirmation", async () => {
    browseAs(aliceSession);
    for (const confirm of ["", "delete", "@bob", "alice2", 42]) {
      const response = await DELETE(deleteRequest(confirm));
      expect(response.status).toBe(400);
    }
    expect(await aliceRows()).toBe(1);
  });

  it("cannot be pointed at another wallet", async () => {
    // Bob is signed in and names Alice in every way a request could.
    browseAs(bobSession);
    const response = await DELETE(
      new Request(`${URL_PATH}?wallet=${alice.address}`, {
        method: "DELETE",
        headers: {
          "x-forwarded-host": "localhost:3000",
          origin: ORIGIN,
          "content-type": "application/json",
        },
        body: JSON.stringify({ confirm: "@alice", wallet: alice.address }),
      }),
    );
    // "@alice" is not Bob's confirmation phrase, and the extra fields are ignored.
    expect(response.status).toBe(400);
    expect(await aliceRows()).toBe(1);
    expect(await count("profiles", "wallet = $1", [alice.address])).toBe(1);
  });

  it("deletes the off-chain data of the signed-in wallet and nothing else", async () => {
    browseAs(aliceSession);
    const response = await DELETE(deleteRequest("  @Alice "));
    expect(response.status).toBe(200);
    const { deleted } = (await response.json()) as { deleted: DeletionSummary };
    expect(deleted).toEqual({
      profile: true,
      comments: 1,
      likes: 1,
      following: 1,
      stories: 1,
      // Her view of Bob's story, and Bob's view of hers.
      storyViews: 2,
      // Avatar, story picture and the unused upload.
      files: 3,
      blocks: 0,
    });

    // Gone: everything social that Alice wrote, plus the files behind it.
    expect(await count("profiles", "wallet = $1", [alice.address])).toBe(0);
    expect(await count("comments", "wallet = $1", [alice.address])).toBe(0);
    expect(await count("likes", "wallet = $1", [alice.address])).toBe(0);
    expect(await count("follows", "follower = $1", [alice.address])).toBe(0);
    expect(await count("stories", "creator = $1", [alice.address])).toBe(0);
    expect(await count("story_views", "viewer = $1 or story_id = $2", [alice.address, "story-of-alice"])).toBe(0);
    expect(await fileExists("public", files.aliceAvatar)).toBe(false);
    expect(await fileExists("private", files.aliceStory)).toBe(false);
    expect(await fileExists("public", files.aliceUnused)).toBe(false);

    // Kept: what her on-chain posts and disputes point at, and the faucet's log.
    expect(await count("post_content", "creator = $1", [alice.address])).toBe(1);
    expect(await count("proofs", "creator = $1", [alice.address])).toBe(1);
    expect(await count("dispute_notes", "supporter = $1", [alice.address])).toBe(1);
    expect(await count("faucet_grants", "wallet = $1", [alice.address])).toBe(1);
    expect(await count("media", "owner = $1", [alice.address])).toBe(2);
    expect(await fileExists("public", files.alicePostPicture)).toBe(true);
    expect(await fileExists("public", files.aliceProof)).toBe(true);

    // Untouched: Bob, including his decision to follow Alice.
    expect(await count("profiles", "wallet = $1", [bob.address])).toBe(1);
    expect(await count("comments", "wallet = $1", [bob.address])).toBe(1);
    expect(await count("likes", "wallet = $1", [bob.address])).toBe(1);
    expect(await count("follows", "follower = $1 and followee = $2", [bob.address, alice.address])).toBe(1);
    expect(await count("stories", "creator = $1", [bob.address])).toBe(1);
    expect(await count("media", "owner = $1", [bob.address])).toBe(2);
    expect(await fileExists("public", files.bobAvatar)).toBe(true);
    expect(await fileExists("private", files.bobStory)).toBe(true);
  });

  it("leaves an export that shows only what was kept", async () => {
    browseAs(aliceSession);
    const data = (await (await GET(exportRequest())).json()) as UserDataExport;
    expect(data.profile).toBeNull();
    for (const key of ["following", "likes", "comments", "stories", "storyViews"] as const) {
      expect(data[key]).toEqual([]);
    }
    expect(data.followers.map((row) => row.wallet)).toEqual([bob.address]);
    expect(data.files.map((row) => row.key).sort()).toEqual(
      [files.alicePostPicture, files.aliceProof].sort(),
    );
    expect(data.posts).toHaveLength(1);
  });

  it("can be repeated", async () => {
    browseAs(aliceSession);
    const response = await DELETE(deleteRequest("@alice"));
    expect(response.status).toBe(200);
    const { deleted } = (await response.json()) as { deleted: DeletionSummary };
    expect(deleted).toEqual({
      profile: false,
      comments: 0,
      likes: 0,
      following: 0,
      stories: 0,
      storyViews: 0,
      files: 0,
      blocks: 0,
    });
  });

  it("asks a wallet without a username to type the word instead", async () => {
    browseAs(carolSession);
    expect((await DELETE(deleteRequest("@carol"))).status).toBe(400);
    expect((await DELETE(deleteRequest("delete"))).status).toBe(200);
  });
});

describe("test isolation", () => {
  it("ran against a throw-away data folder", () => {
    expect(dataDir.startsWith(tmpdir())).toBe(true);
    expect(existsSync(path.join(dataDir, "pglite"))).toBe(true);
  });
});
