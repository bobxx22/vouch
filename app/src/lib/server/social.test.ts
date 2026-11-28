import { rmSync } from "node:fs";

import {
  generateKeyPair,
  getAddressFromPublicKey,
  getBase58Decoder,
  signBytes,
} from "@solana/kit";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * The settings routes that act on the signed-in wallet's own social data: "Your activity",
 * deleting one's comments, closing and reopening the account. Real sign-in with keypairs, real
 * route handlers and a real embedded database; the chain is a stand-in.
 */

const { jar, usernames, dataDir, posts, moneyCalls, fakeTx, backers, deferred } = vi.hoisted(() => {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const fs = require("node:fs") as typeof import("node:fs");
  const os = require("node:os") as typeof import("node:os");
  const nodePath = require("node:path") as typeof import("node:path");
  /* eslint-enable @typescript-eslint/no-require-imports */
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), "vouch-social-"));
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
    /** Posts on the stand-in chain: address -> title and creator. */
    posts: new Map<string, { title: string; creator: string }>(),
    /** Which wallets the on-chain history was asked for. */
    moneyCalls: [] as string[],
    /** Transactions on the stand-in chain, by signature. */
    fakeTx: new Map<string, { signature: string; blockTime: number; events: unknown[] }>(),
    /** Current contributors of each post. */
    backers: new Map<string, string[]>(),
    /** Work a route scheduled with `after()`, run at once in these tests. */
    deferred: [] as Promise<unknown>[],
    jar: {
      values,
      get: (name: string) => (values.has(name) ? { name, value: values.get(name)! } : undefined),
      set: (name: string, value: string) => void values.set(name, value),
      delete: (name: string) => void values.delete(name),
    },
  };
});

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (work: () => unknown) => void deferred.push(Promise.resolve().then(work)),
}));
vi.mock("next/headers", () => ({ cookies: async () => jar }));
vi.mock("@/lib/server/chain", () => ({
  getProfile: async (wallet: string) =>
    usernames.has(wallet) ? { username: usernames.get(wallet) } : undefined,
  listProfiles: async () =>
    new Map(
      [...usernames.entries()].map(([wallet, username]) => [
        wallet,
        { authority: wallet, username, totalReceived: 0n },
      ]),
    ),
  listPosts: async () =>
    [...posts.entries()].map(([address, post]) => ({
      address,
      data: { title: post.title, creator: post.creator },
    })),
  invalidateChainCache: () => undefined,
  getPost: async (address: string) =>
    posts.has(address) ? { address, post: { creator: posts.get(address)!.creator } } : undefined,
  // The moderator of these tests is Carol.
  getConfig: async () => ({ admin: carolAddress(), arbiter: carolAddress() }),
  listContributions: async (post: string) =>
    (backers.get(post) ?? []).map((supporter) => ({ address: `c-${supporter}`, data: { supporter } })),
}));
vi.mock("@/lib/server/tx-events", () => ({
  transactionEvents: async (signature: string) => fakeTx.get(signature) ?? null,
  walletMoneyEvents: async (wallet: string) => {
    moneyCalls.push(wallet);
    return [
      {
        signature: `sig-of-${wallet.slice(0, 6)}`,
        blockTime: 1_764_300_000,
        events: [
          {
            kind: "contributed",
            post: POST_OF_BOB,
            creator: bobAddress(),
            supporter: wallet,
            amount: 5_000_000n,
            optionIndex: 255,
          },
        ],
      },
    ];
  },
}));

import { POST as blockRoute } from "@/app/api/blocks/route";
import { POST as muteRoute } from "@/app/api/mutes/route";
import { POST as hideRoute } from "@/app/api/posts/[address]/hide/route";
import { POST as reportRoute } from "@/app/api/posts/[address]/report/route";
import { POST as saveRoute } from "@/app/api/posts/[address]/save/route";
import { GET as reportsRoute } from "@/app/api/reports/route";
import { GET as countRoute } from "@/app/api/notifications/count/route";
import { POST as readRoute } from "@/app/api/notifications/read/route";
import { GET as notificationsRoute } from "@/app/api/notifications/route";
import {
  GET as notificationSettingsRoute,
  PUT as saveNotificationSettingsRoute,
} from "@/app/api/notifications/settings/route";
import { POST as reportTxRoute } from "@/app/api/notifications/tx/route";
import { DELETE as closeAccountRoute, POST as reopenAccountRoute } from "@/app/api/me/account/route";
import { GET as myBlocksRoute } from "@/app/api/me/blocks/route";
import { GET as activityRoute } from "@/app/api/me/activity/route";
import { GET as historyRoute } from "@/app/api/me/history/route";
import { POST as followRoute } from "@/app/api/follow/route";
import {
  DELETE as deleteCommentRoute,
  GET as commentsRoute,
  POST as addCommentRoute,
} from "@/app/api/posts/[address]/comments/route";
import { feedFiltersOf } from "@/lib/server/curation";
import { query } from "@/lib/server/db";
import { getProfileDto, searchPeople } from "@/lib/server/profiles";
import { completeSignIn, issueChallenge } from "@/lib/server/session";
import { buildSignInMessage } from "@/lib/shared/siws";
import type { NotificationDto } from "@/lib/shared/notifications";
import type { ActivityDto, MoneyEntryDto } from "@/lib/shared/types";

const SESSION_COOKIE = "vouch_session";
const ORIGIN = "http://localhost:3000";
// Valid addresses (the routes parse them); no account behind them on the stand-in chain.
const POST_OF_ALICE = "CPaG3Ltppz5p8JcobUihXd9ud1fj7m6rqC49qW5Udfdn";
const POST_OF_BOB = "B7JnUxb7GVS7sMiquKEyg1RYXrDpU18yPUZSwjCSkZYL";

type TestWallet = { address: string; keys: CryptoKeyPair };

let alice: TestWallet;
let bob: TestWallet;
let carol: TestWallet;
const sessions: Record<string, string> = {};

function bobAddress(): string {
  return bob.address;
}

function carolAddress(): string {
  return carol.address;
}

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

function browseAs(wallet: TestWallet | null): void {
  jar.values.clear();
  if (wallet) jar.set(SESSION_COOKIE, sessions[wallet.address]!);
}

function request(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) {
  return new Request(`${ORIGIN}${path}`, {
    method: init.method ?? "GET",
    headers: {
      "x-forwarded-host": "localhost:3000",
      ...(init.method && init.method !== "GET" ? { origin: ORIGIN } : {}),
      ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
      ...init.headers,
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

const params = <T extends object>(value: T) => ({ params: Promise.resolve(value) });

async function count(table: string, where: string, values: unknown[]): Promise<number> {
  const rows = await query<{ total: number | string }>(
    `select count(*) as total from ${table} where ${where}`,
    values,
  );
  return Number(rows[0]?.total ?? 0);
}

beforeAll(async () => {
  [alice, bob, carol] = await Promise.all([newWallet(), newWallet(), newWallet()]);
  usernames.set(alice.address, "alice");
  usernames.set(bob.address, "bob");
  posts.set(POST_OF_ALICE, { title: "Alice's ask", creator: alice.address });
  posts.set(POST_OF_BOB, { title: "Bob's promise", creator: bob.address });
  for (const wallet of [alice, bob]) {
    await query("insert into profiles (wallet, username, display_name) values ($1, $2, $3)", [
      wallet.address,
      usernames.get(wallet.address),
      `${usernames.get(wallet.address)} display`,
    ]);
  }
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
    "alice on bob's promise",
    POST_OF_ALICE,
    bob.address,
    "bob on alice's ask",
  ]);
  await query(
    `insert into stories (id, creator, kind, access, expires_at)
     values ('story-of-alice', $1, 'text', 'public', now() + interval '1 day')`,
    [alice.address],
  );
  for (const wallet of [alice, bob, carol]) sessions[wallet.address] = await signIn(wallet);
}, 60_000);

afterAll(() => {
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 3 });
});

describe("GET /api/me/activity", () => {
  it("refuses a visitor who is not signed in", async () => {
    browseAs(null);
    expect((await activityRoute(request("/api/me/activity"))).status).toBe(401);
  });

  it("refuses a request another site triggered", async () => {
    browseAs(alice);
    const response = await activityRoute(
      request("/api/me/activity", { headers: { "sec-fetch-site": "cross-site" } }),
    );
    expect(response.status).toBe(403);
  });

  it("lists only the signed-in wallet's own comments, likes, follows and stories", async () => {
    browseAs(alice);
    const response = await activityRoute(request("/api/me/activity"));
    expect(response.status).toBe(200);
    const { activity } = (await response.json()) as { activity: ActivityDto };
    expect(activity.comments.map((row) => row.body)).toEqual(["alice on bob's promise"]);
    expect(activity.comments[0]!.postTitle).toBe("Bob's promise");
    expect(activity.likes.map((row) => row.post)).toEqual([POST_OF_BOB]);
    expect(activity.following.map((row) => row.wallet)).toEqual([bob.address]);
    expect(activity.stories.map((row) => row.id)).toEqual(["story-of-alice"]);
    // Nothing of Bob's leaks into Alice's page.
    expect(JSON.stringify(activity)).not.toContain("bob on alice's ask");
  });

  it("is empty for a wallet that did nothing", async () => {
    browseAs(carol);
    const { activity } = (await (await activityRoute(request("/api/me/activity"))).json()) as {
      activity: ActivityDto;
    };
    expect(activity).toEqual({ comments: [], likes: [], following: [], stories: [] });
  });
});

describe("GET /api/me/history", () => {
  it("refuses a visitor who is not signed in, without reading the chain", async () => {
    moneyCalls.length = 0;
    browseAs(null);
    expect((await historyRoute(request("/api/me/history"))).status).toBe(401);
    expect(moneyCalls).toEqual([]);
  });

  it("reads the chain for the session's wallet and nobody else", async () => {
    moneyCalls.length = 0;
    browseAs(carol);
    const response = await historyRoute(request(`/api/me/history?wallet=${alice.address}`));
    expect(response.status).toBe(200);
    expect(moneyCalls).toEqual([carol.address]);
    const { entries } = (await response.json()) as { entries: MoneyEntryDto[] };
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: "contribution",
      amount: "5000000",
      post: POST_OF_BOB,
      postTitle: "Bob's promise",
    });
    expect(entries[0]!.counterparty?.username).toBe("bob");
  });
});

describe("DELETE /api/posts/[address]/comments", () => {
  async function commentId(wallet: TestWallet): Promise<string> {
    const rows = await query<{ id: string | number }>("select id from comments where wallet = $1", [
      wallet.address,
    ]);
    return String(rows[0]!.id);
  }

  it("does not delete another wallet's comment", async () => {
    const bobs = await commentId(bob);
    browseAs(alice);
    const response = await deleteCommentRoute(
      request(`/api/posts/${POST_OF_ALICE}/comments?id=${bobs}`, { method: "DELETE" }),
      params({ address: POST_OF_ALICE }),
    );
    expect(response.status).toBe(404);
    expect(await count("comments", "id = $1", [bobs])).toBe(1);
  });

  it("refuses a cross-site request and a request without a session", async () => {
    const alices = await commentId(alice);
    browseAs(alice);
    const crossSite = await deleteCommentRoute(
      request(`/api/posts/${POST_OF_BOB}/comments?id=${alices}`, {
        method: "DELETE",
        headers: { origin: "https://evil.example" },
      }),
      params({ address: POST_OF_BOB }),
    );
    expect(crossSite.status).toBe(403);
    browseAs(null);
    const anonymous = await deleteCommentRoute(
      request(`/api/posts/${POST_OF_BOB}/comments?id=${alices}`, { method: "DELETE" }),
      params({ address: POST_OF_BOB }),
    );
    expect(anonymous.status).toBe(401);
    expect(await count("comments", "id = $1", [alices])).toBe(1);
  });

  it("deletes the signed-in wallet's own comment", async () => {
    const alices = await commentId(alice);
    browseAs(alice);
    const response = await deleteCommentRoute(
      request(`/api/posts/${POST_OF_BOB}/comments?id=${alices}`, { method: "DELETE" }),
      params({ address: POST_OF_BOB }),
    );
    expect(response.status).toBe(200);
    expect(await count("comments", "wallet = $1", [alice.address])).toBe(0);
    expect(await count("comments", "wallet = $1", [bob.address])).toBe(1);
  });
});

describe("closing an account", () => {
  it("needs the typed @username", async () => {
    browseAs(bob);
    const response = await closeAccountRoute(
      request("/api/me/account", { method: "DELETE", body: { confirm: "@alice" } }),
    );
    expect(response.status).toBe(400);
    expect(await count("closed_accounts", "wallet = $1", [bob.address])).toBe(0);
  });

  it("deletes the off-chain data, hides the profile and leaves other wallets alone", async () => {
    browseAs(bob);
    const response = await closeAccountRoute(
      request("/api/me/account", { method: "DELETE", body: { confirm: "@bob" } }),
    );
    expect(response.status).toBe(200);
    expect(await count("closed_accounts", "wallet = $1", [bob.address])).toBe(1);
    expect(await count("comments", "wallet = $1", [bob.address])).toBe(0);
    expect(await count("follows", "follower = $1", [bob.address])).toBe(0);
    expect(await count("profiles", "wallet = $1", [bob.address])).toBe(0);
    // Alice's own rows are untouched, including her follow of Bob (her choice).
    expect(await count("follows", "follower = $1", [alice.address])).toBe(1);
    expect((await getProfileDto(bob.address as never)).closed).toBe(true);
    expect((await getProfileDto(alice.address as never)).closed).toBe(false);
    // Bob is no longer found by the search; Alice still is.
    expect((await searchPeople("bob")).map((person) => person.wallet)).not.toContain(bob.address);
    expect((await searchPeople("alice")).map((person) => person.wallet)).toContain(alice.address);
  });

  it("keeps a closed account from writing until it is reopened", async () => {
    browseAs(bob);
    const comment = await addCommentRoute(
      request(`/api/posts/${POST_OF_ALICE}/comments`, { method: "POST", body: { body: "still here" } }),
      params({ address: POST_OF_ALICE }),
    );
    expect(comment.status).toBe(403);
    const follow = await followRoute(
      request("/api/follow", { method: "POST", body: { wallet: alice.address, follow: true } }),
    );
    expect(follow.status).toBe(403);

    expect((await reopenAccountRoute(request("/api/me/account", { method: "POST" }))).status).toBe(200);
    expect(await count("closed_accounts", "wallet = $1", [bob.address])).toBe(0);
    const again = await addCommentRoute(
      request(`/api/posts/${POST_OF_ALICE}/comments`, { method: "POST", body: { body: "back again" } }),
      params({ address: POST_OF_ALICE }),
    );
    expect(again.status).toBe(200);
  });

  it("cannot close or reopen anything without a session", async () => {
    browseAs(null);
    expect(
      (await closeAccountRoute(request("/api/me/account", { method: "DELETE", body: { confirm: "@alice" } })))
        .status,
    ).toBe(401);
    expect((await reopenAccountRoute(request("/api/me/account", { method: "POST" }))).status).toBe(401);
    expect(await count("closed_accounts", "true", [])).toBe(0);
  });
});

describe("blocking", () => {
  const block = (wallet: TestWallet, on: boolean) =>
    blockRoute(request("/api/blocks", { method: "POST", body: { wallet: wallet.address, block: on } }));
  const follow = (wallet: TestWallet) =>
    followRoute(request("/api/follow", { method: "POST", body: { wallet: wallet.address, follow: true } }));
  const comment = (post: string, body: string) =>
    addCommentRoute(request(`/api/posts/${post}/comments`, { method: "POST", body: { body } }), params({ address: post }));
  const commentsOn = async (post: string) =>
    ((await (await commentsRoute(request(`/api/posts/${post}/comments`), params({ address: post }))).json()) as {
      comments: { body: string; author: { wallet: string } }[];
    }).comments;

  it("needs a session, and nobody can block themselves", async () => {
    browseAs(null);
    expect((await block(bob, true)).status).toBe(401);
    browseAs(alice);
    expect((await block(alice, true)).status).toBe(400);
    expect(await count("blocks", "true", [])).toBe(0);
  });

  it("ends the follows between the two, both ways", async () => {
    browseAs(bob);
    expect((await follow(alice)).status).toBe(200);
    expect(await count("follows", "(follower = $1 and followee = $2) or (follower = $2 and followee = $1)", [alice.address, bob.address])).toBe(2);
    browseAs(alice);
    expect((await block(bob, true)).status).toBe(200);
    expect(await count("follows", "(follower = $1 and followee = $2) or (follower = $2 and followee = $1)", [alice.address, bob.address])).toBe(0);
  });

  it("keeps the blocked wallet from following or commenting", async () => {
    browseAs(bob);
    expect((await follow(alice)).status).toBe(403);
    expect((await comment(POST_OF_ALICE, "let me in")).status).toBe(403);
    // Bob can still comment where Alice is not the creator.
    expect((await comment(POST_OF_BOB, "my own post")).status).toBe(200);
    // And Alice cannot follow someone she blocked until she unblocks.
    browseAs(alice);
    expect((await follow(bob)).status).toBe(403);
  });

  it("hides the blocked wallet's comments from the one who blocked it, and only from her", async () => {
    browseAs(alice);
    expect((await commentsOn(POST_OF_BOB)).map((row) => row.author.wallet)).not.toContain(bob.address);
    browseAs(carol);
    expect((await commentsOn(POST_OF_BOB)).map((row) => row.author.wallet)).toContain(bob.address);
    browseAs(null);
    expect((await commentsOn(POST_OF_BOB)).map((row) => row.author.wallet)).toContain(bob.address);
  });

  it("lists the signed-in wallet's own blocks only", async () => {
    browseAs(alice);
    const mine = (await (await myBlocksRoute(request("/api/me/blocks"))).json()) as {
      blocked: { wallet: string }[];
    };
    expect(mine.blocked.map((row) => row.wallet)).toEqual([bob.address]);
    browseAs(bob);
    const his = (await (await myBlocksRoute(request("/api/me/blocks"))).json()) as {
      blocked: { wallet: string }[];
    };
    expect(his.blocked).toEqual([]);
    browseAs(null);
    expect((await myBlocksRoute(request("/api/me/blocks"))).status).toBe(401);
  });

  it("lifts everything when unblocked", async () => {
    browseAs(alice);
    expect((await block(bob, false)).status).toBe(200);
    browseAs(bob);
    expect((await follow(alice)).status).toBe(200);
    expect((await comment(POST_OF_ALICE, "thanks for unblocking")).status).toBe(200);
  });
});

describe("notifications", () => {
  /** Lets the work routes scheduled with `after()` finish. */
  const settle = async () => {
    await Promise.all(deferred.splice(0));
  };
  const inbox = async (wallet: TestWallet | null) => {
    browseAs(wallet);
    return notificationsRoute(request("/api/notifications"));
  };
  const itemsOf = async (wallet: TestWallet) =>
    (await (await inbox(wallet)).json()) as { items: NotificationDto[]; unread: number };
  const unread = async (wallet: TestWallet) => {
    browseAs(wallet);
    return ((await (await countRoute()).json()) as { unread: number }).unread;
  };
  const report = (signature: string, headers: Record<string, string> = {}) =>
    reportTxRoute(request("/api/notifications/tx", { method: "POST", body: { signature }, headers }));
  /** A string the route accepts as a signature (base58, 88 characters). */
  const signature = (tag: string) => `${tag}${"Q".repeat(88 - tag.length)}`;

  beforeAll(async () => {
    // Work the earlier tests scheduled must land before the slate is wiped.
    await Promise.all(deferred.splice(0));
    await query("delete from notifications");
    await query("delete from follows");
  });

  it("tells a creator about a comment on their post, and nobody else", async () => {
    browseAs(bob);
    const response = await addCommentRoute(
      request(`/api/posts/${POST_OF_ALICE}/comments`, {
        method: "POST",
        body: { body: "great ask, count me in" },
      }),
      params({ address: POST_OF_ALICE }),
    );
    expect(response.status).toBe(200);
    await settle();
    const { items } = await itemsOf(alice);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: "comment",
      post: POST_OF_ALICE,
      text: "great ask, count me in",
      read: false,
    });
    expect(items[0]!.actor?.wallet).toBe(bob.address);
    expect((await itemsOf(bob)).items).toEqual([]);
  });

  it("tells about a new follower once, however often they follow again", async () => {
    browseAs(carol);
    const follow = (on: boolean) =>
      followRoute(request("/api/follow", { method: "POST", body: { wallet: alice.address, follow: on } }));
    expect((await follow(true)).status).toBe(200);
    await follow(false);
    await follow(true);
    await settle();
    const kinds = (await itemsOf(alice)).items.map((item) => item.kind);
    expect(kinds.filter((kind) => kind === "follower")).toHaveLength(1);
  });

  it("serves only the signed-in wallet's own notifications", async () => {
    expect((await inbox(null)).status).toBe(401);
    browseAs(alice);
    const crossSite = await notificationsRoute(
      request("/api/notifications", { headers: { "sec-fetch-site": "cross-site" } }),
    );
    expect(crossSite.status).toBe(403);
    expect((await itemsOf(carol)).items).toEqual([]);
    browseAs(null);
    expect(((await (await countRoute()).json()) as { unread: number }).unread).toBe(0);
  });

  it("notifies a creator about a contribution read from the chain, once", async () => {
    const sig = signature("contribute");
    fakeTx.set(sig, {
      signature: sig,
      blockTime: 1_764_300_000,
      events: [
        {
          kind: "contributed",
          post: POST_OF_ALICE,
          creator: alice.address,
          supporter: bob.address,
          amount: 7_000_000n,
          optionIndex: 255,
        },
      ],
    });
    browseAs(null);
    const first = await report(sig);
    expect(first.status).toBe(200);
    expect(((await first.json()) as { notified: number }).notified).toBe(1);
    expect(((await (await report(sig)).json()) as { notified: number }).notified).toBe(0);
    const contribution = (await itemsOf(alice)).items.find((item) => item.kind === "contribution");
    expect(contribution).toMatchObject({ amount: "7000000", post: POST_OF_ALICE, postTitle: "Alice's ask" });
    expect(contribution!.actor?.wallet).toBe(bob.address);
  });

  it("refuses malformed and cross-site reports, and ignores unknown transactions", async () => {
    browseAs(null);
    expect((await report("not-a-signature")).status).toBe(400);
    expect((await report(signature("crosssite"), { origin: "https://evil.example" })).status).toBe(403);
    const unknown = await report(signature("unknown"));
    expect(((await unknown.json()) as { notified: number }).notified).toBe(0);
  });

  it("tells every backer that a proof arrived", async () => {
    backers.set(POST_OF_BOB, [alice.address, carol.address]);
    const sig = signature("proof");
    fakeTx.set(sig, {
      signature: sig,
      blockTime: 1_764_300_100,
      events: [{ kind: "proofSubmitted", post: POST_OF_BOB, reviewDeadlineTs: 1_764_400_000 }],
    });
    expect(((await (await report(sig)).json()) as { notified: number }).notified).toBe(2);
    for (const wallet of [alice, carol]) {
      const proof = (await itemsOf(wallet)).items.find((item) => item.kind === "promise");
      expect(proof).toMatchObject({ event: "proofSubmitted", post: POST_OF_BOB });
      expect(proof!.actor?.wallet).toBe(bob.address);
    }
    expect((await itemsOf(bob)).items.some((item) => item.kind === "promise")).toBe(false);
  });

  it("marks only the reader's own notifications as read", async () => {
    const carols = (await itemsOf(carol)).items.map((item) => item.id);
    browseAs(alice);
    const response = await readRoute(
      request("/api/notifications/read", { method: "POST", body: { ids: carols } }),
    );
    expect(response.status).toBe(200);
    expect(await unread(carol)).toBe(carols.length);

    const before = await unread(alice);
    expect(before).toBeGreaterThan(1);
    const [firstOfAlice] = (await itemsOf(alice)).items;
    browseAs(alice);
    await readRoute(request("/api/notifications/read", { method: "POST", body: { ids: [firstOfAlice!.id] } }));
    expect(await unread(alice)).toBe(before - 1);
    browseAs(alice);
    await readRoute(request("/api/notifications/read", { method: "POST", body: { all: true } }));
    expect(await unread(alice)).toBe(0);
    expect(await unread(carol)).toBe(carols.length);
  });

  it("collects nothing of a kind that is switched off, and hides what was collected", async () => {
    browseAs(alice);
    const invalid = await saveNotificationSettingsRoute(
      request("/api/notifications/settings", { method: "PUT", body: { muted: ["everything"] } }),
    );
    expect(invalid.status).toBe(400);
    const saved = await saveNotificationSettingsRoute(
      request("/api/notifications/settings", { method: "PUT", body: { muted: ["comment"] } }),
    );
    expect(((await saved.json()) as { muted: string[] }).muted).toEqual(["comment"]);
    browseAs(alice);
    const settings = await notificationSettingsRoute(request("/api/notifications/settings"));
    expect(((await settings.json()) as { muted: string[] }).muted).toEqual(["comment"]);

    browseAs(bob);
    await addCommentRoute(
      request(`/api/posts/${POST_OF_ALICE}/comments`, { method: "POST", body: { body: "one more" } }),
      params({ address: POST_OF_ALICE }),
    );
    await settle();
    expect(await count("notifications", "recipient = $1 and kind = 'comment'", [alice.address])).toBe(1);
    expect((await itemsOf(alice)).items.some((item) => item.kind === "comment")).toBe(false);

    browseAs(alice);
    await saveNotificationSettingsRoute(
      request("/api/notifications/settings", { method: "PUT", body: { muted: [] } }),
    );
    expect((await itemsOf(alice)).items.some((item) => item.kind === "comment")).toBe(true);
  });

  it("delivers nothing from someone the recipient blocked", async () => {
    browseAs(alice);
    await blockRoute(request("/api/blocks", { method: "POST", body: { wallet: carol.address, block: true } }));
    const sig = signature("tip");
    fakeTx.set(sig, {
      signature: sig,
      blockTime: 1_764_300_200,
      events: [{ kind: "tipped", creator: alice.address, supporter: carol.address, amount: 1_000_000n }],
    });
    expect(((await (await report(sig)).json()) as { notified: number }).notified).toBe(0);
    // Carol's earlier follow is hidden from Alice as well.
    expect((await itemsOf(alice)).items.some((item) => item.actor?.wallet === carol.address)).toBe(false);
    browseAs(alice);
    await blockRoute(request("/api/blocks", { method: "POST", body: { wallet: carol.address, block: false } }));
  });
});

describe("the menu of a post", () => {
  type PostRoute = (request: Request, ctx: { params: Promise<{ address: string }> }) => Promise<Response>;
  const post = (route: unknown, name: string, address: string, body: unknown) =>
    (route as PostRoute)(request(`/api/posts/${address}/${name}`, { method: "POST", body }), params({ address }));

  it("needs a session for every action", async () => {
    browseAs(null);
    expect((await post(saveRoute, "save", POST_OF_BOB, { saved: true })).status).toBe(401);
    expect((await post(hideRoute, "hide", POST_OF_BOB, { hidden: true })).status).toBe(401);
    expect((await post(reportRoute, "report", POST_OF_BOB, { reason: "spam" })).status).toBe(401);
    expect(
      (await muteRoute(request("/api/mutes", { method: "POST", body: { creator: bob.address, muted: true } }))).status,
    ).toBe(401);
  });

  it("saves and unsaves for the signed-in wallet only", async () => {
    browseAs(alice);
    expect((await post(saveRoute, "save", POST_OF_BOB, { saved: true })).status).toBe(200);
    expect(await count("saved_posts", "wallet = $1 and post = $2", [alice.address, POST_OF_BOB])).toBe(1);
    expect(await count("saved_posts", "wallet = $1", [bob.address])).toBe(0);
    await post(saveRoute, "save", POST_OF_BOB, { saved: false });
    expect(await count("saved_posts", "wallet = $1", [alice.address])).toBe(0);
  });

  it("hides a post and mutes a creator for that wallet's feed alone", async () => {
    browseAs(alice);
    expect((await post(hideRoute, "hide", POST_OF_BOB, { hidden: true })).status).toBe(200);
    expect(
      (await muteRoute(request("/api/mutes", { method: "POST", body: { creator: bob.address, muted: true } }))).status,
    ).toBe(200);
    const alices = await feedFiltersOf(alice.address);
    expect([...alices.hiddenPosts]).toEqual([POST_OF_BOB]);
    expect([...alices.mutedCreators]).toEqual([bob.address]);
    const carols = await feedFiltersOf(carol.address);
    expect(carols.hiddenPosts.size + carols.mutedCreators.size).toBe(0);
    // Undo.
    await post(hideRoute, "hide", POST_OF_BOB, { hidden: false });
    await muteRoute(request("/api/mutes", { method: "POST", body: { creator: bob.address, muted: false } }));
    const after = await feedFiltersOf(alice.address);
    expect(after.hiddenPosts.size + after.mutedCreators.size).toBe(0);
    // Nobody mutes themselves.
    const self = await muteRoute(
      request("/api/mutes", { method: "POST", body: { creator: alice.address, muted: true } }),
    );
    expect(self.status).toBe(400);
  });

  it("files one report per reporter and post, and refuses bad ones", async () => {
    browseAs(alice);
    expect((await post(reportRoute, "report", POST_OF_BOB, { reason: "spam" })).status).toBe(200);
    expect((await post(reportRoute, "report", POST_OF_BOB, { reason: "scam", note: "asks twice" })).status).toBe(200);
    expect(await count("reports", "reporter = $1 and post = $2", [alice.address, POST_OF_BOB])).toBe(1);
    expect((await post(reportRoute, "report", POST_OF_BOB, { reason: "because" })).status).toBe(400);
    // Nobody reports their own post.
    browseAs(bob);
    expect((await post(reportRoute, "report", POST_OF_BOB, { reason: "spam" })).status).toBe(400);
    // A post that is not on the chain cannot be reported.
    const nowhere = "Gwz5Ab8AAiXFR5yxH2Pcc1fd5oBqBm1kp5c5tVBo8Qjp";
    expect((await post(reportRoute, "report", nowhere, { reason: "spam" })).status).toBe(404);
  });

  it("shows the reports to the moderator and to nobody else", async () => {
    browseAs(null);
    expect((await reportsRoute(request("/api/reports"))).status).toBe(401);
    browseAs(alice);
    expect((await reportsRoute(request("/api/reports"))).status).toBe(403);
    browseAs(carol);
    const response = await reportsRoute(request("/api/reports"));
    expect(response.status).toBe(200);
    const { reports } = (await response.json()) as {
      reports: { post: string; reason: string; note: string | null; reporter: { wallet: string } }[];
    };
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ post: POST_OF_BOB, reason: "scam", note: "asks twice" });
    expect(reports[0]!.reporter.wallet).toBe(alice.address);
  });
});
