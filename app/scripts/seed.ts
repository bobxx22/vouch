/**
 * Demo data: four creators with profiles, posts of every kind, cross-support, comments and
 * stories, so that a fresh deployment does not open on an empty feed.
 *
 *   pnpm script seed              # everything that is missing
 *   pnpm script seed stories      # only refresh the 24-hour stories
 *
 * The on-chain part goes straight to devnet with the same instruction builders the app uses.
 * The off-chain part (descriptions, bios, comments, stories) goes through the app's public
 * API, signed in with each creator's wallet exactly like a browser would, so the script needs
 * the app to be running: locally by default, or wherever SEED_APP_URL points.
 *
 * It is safe to run again: it looks at what already exists and only adds the rest. That also
 * makes it the way to move to a new database: the chain keeps the posts, a second run fills
 * the descriptions and the social data back in.
 *
 * The creators' keys are throw-away devnet keys kept outside the repository in
 * `~/.config/solana/vouch-seed-wallets.json`.
 */
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import {
  createClient,
  createKeyPairSignerFromPrivateKeyBytes,
  getBase58Decoder,
  type KeyPairSigner,
  lamports,
  signBytes,
} from "@solana/kit";
import { solanaRpc } from "@solana/kit-plugin-rpc";
import { signer as signerPlugin } from "@solana/kit-plugin-signer";
import { getTransferSolInstruction } from "@solana-program/system";
import { fetchMaybeToken } from "@solana-program/token";

import {
  AuctionMode,
  fetchMaybeContribution,
  fetchMaybePost,
  fetchMaybeProfile,
  FundingMode,
  PostStatus,
} from "../src/generated/vouch";
import { fromHex } from "../src/lib/shared/content";
import { buildSignInMessage } from "../src/lib/shared/siws";
import * as actions from "../src/lib/solana/actions";
import { contributionPda, postPda, profilePda, usdcAta } from "../src/lib/solana/pdas";
import { sendAndConfirm } from "../src/lib/solana/send";
import { createDeployerClient, expandHome, RPC_URL, sleep, usdc } from "./lib";
import { encodePng } from "./png";
import { avatar, BLUE, GOLD, GREEN, MAGENTA, type Motif, poster, PURPLE, type Rgb as PosterRgb } from "./posters";

const APP_URL = (
  process.env.SEED_APP_URL ??
  process.env.NEXT_PUBLIC_APP_URL ??
  "http://localhost:3000"
).replace(/\/$/, "");
const WALLETS_FILE = expandHome("~/.config/solana/vouch-seed-wallets.json");
const DAY = 86_400;
const storiesOnly = process.argv[2] === "stories";
/** `pnpm script seed showcase`: only the avatars and the posts with pictures and stages. */
const showcaseOnly = process.argv[2] === "showcase";

// ---------------------------------------------------------------------------
// The cast
// ---------------------------------------------------------------------------

type SeedPost =
  | {
      kind: "ask";
      title: string;
      description: string;
      goal: number;
      days: number;
      allOrNothing: boolean;
    }
  | {
      kind: "promise";
      title: string;
      description: string;
      goal: number;
      bondPercent: number;
      days: number;
      deliveryDays: number;
      reviewDays: number;
    }
  | {
      kind: "auction";
      title: string;
      description: string;
      mode: AuctionMode;
      options: string[];
      viewerOptions: boolean;
      days: number;
    };

type SeedStory = {
  access: "public" | "followers" | "supporters";
  minSupport?: number;
  text?: string;
  background?: "purple" | "green" | "magenta" | "ink" | "white";
  /** Generated picture instead of text. */
  picture?: "dusk" | "mint";
};

type Creator = {
  username: string;
  displayName: string;
  bio: string;
  links: string[];
  posts: SeedPost[];
  stories: SeedStory[];
};

const CREATORS: Creator[] = [
  {
    username: "nova",
    displayName: "Nova Reyes",
    bio: "Variety streamer. Chat decides what I play, the wheel decides the rest.",
    links: ["https://twitch.tv/novareyes"],
    posts: [
      {
        kind: "auction",
        title: "Which game do I finish next on stream?",
        description:
          "Back the game you want to see. The wheel knocks options out one by one, and the more an option has behind it, the safer it is. The last one standing gets a full playthrough, start to credits.",
        mode: AuctionMode.WheelElimination,
        options: ["Elden Ring", "Hades II", "Celeste", "Factorio", "Outer Wilds"],
        viewerOptions: true,
        days: 21,
      },
      {
        kind: "auction",
        title: "What colour do I dye my hair for the charity stream?",
        description:
          "One spin, live on stream. Every dollar is a bigger slice for your colour. Whatever the wheel lands on stays for a month.",
        mode: AuctionMode.WheelInstant,
        options: ["Solana purple", "Mint green", "Bleach blonde", "Hot pink"],
        viewerOptions: false,
        days: 30,
      },
      {
        kind: "ask",
        title: "A capture card that does not drop frames",
        description:
          "The old one gives up after two hours and the stream turns into a slideshow. This one is $120 and fixes it for good.",
        goal: 120,
        days: 45,
        allOrNothing: false,
      },
    ],
    stories: [
      { access: "public", text: "Stream starts at 8. The wheel spins at 9.", background: "purple" },
      { access: "supporters", minSupport: 5, picture: "dusk" },
      {
        access: "supporters",
        minSupport: 25,
        text: "The next game is locked in. Top supporters hear it first: it is the one with the owl.",
        background: "green",
      },
    ],
  },
  {
    username: "sam",
    displayName: "Sam Okafor",
    bio: "I build small tools and ship them in public. If I promise a date, there is a bond behind it.",
    links: ["https://github.com/samokafor"],
    posts: [
      {
        kind: "promise",
        title: "An open-source starter kit for Solana Actions",
        description:
          "A template repo with a working tip Blink, tests and a deploy guide, MIT licensed. Proof will be the public repository with a tagged release. If I miss the date, my bond is yours.",
        goal: 200,
        bondPercent: 25,
        days: 30,
        deliveryDays: 30,
        reviewDays: 3,
      },
      {
        kind: "ask",
        title: "Domain and a year of hosting for the side project",
        description:
          "Forty dollars covers the domain and the smallest server for twelve months. All or nothing: if we do not get there, everyone takes their money back.",
        goal: 40,
        days: 40,
        allOrNothing: true,
      },
      {
        kind: "promise",
        title: "Your landing page, designed and live in 48 hours",
        description:
          "One page, responsive, deployed on your domain. I record the build. Supporters of this post vote on whether I delivered.",
        goal: 150,
        bondPercent: 10,
        days: 25,
        deliveryDays: 7,
        reviewDays: 3,
      },
    ],
    stories: [
      { access: "public", text: "Starter kit: the first transfer went through.", background: "magenta" },
    ],
  },
  {
    username: "lena",
    displayName: "Lena Fischer",
    bio: "Tape loops, field recordings, slow drums. Recording an album in a spare room.",
    links: ["https://lenafischer.bandcamp.com"],
    posts: [
      {
        kind: "promise",
        title: "A 10-track lo-fi tape, mixed and mastered",
        description:
          "Ten original tracks, delivered as a download for every supporter. Proof is the finished files. The bond comes back to me only when you accept them.",
        goal: 300,
        bondPercent: 10,
        days: 35,
        deliveryDays: 45,
        reviewDays: 5,
      },
      {
        kind: "auction",
        title: "Which cover goes on the tape?",
        description:
          "Three sketches, one sleeve. No wheel on this one: the cover with the most behind it wins when I close the vote.",
        mode: AuctionMode.TopWins,
        options: ["Night bus window", "Empty pool", "Paper moon"],
        viewerOptions: false,
        days: 28,
      },
      {
        kind: "ask",
        title: "Studio monitors, so the mix survives other speakers",
        description:
          "I have been mixing on headphones. A used pair of monitors is $250 and the tape will sound like it should.",
        goal: 250,
        days: 60,
        allOrNothing: false,
      },
    ],
    stories: [
      { access: "public", picture: "mint" },
      { access: "followers", text: "Track 4 is done. Mixing starts tomorrow.", background: "ink" },
    ],
  },
  {
    username: "tomas",
    displayName: "Tomas Lind",
    bio: "Running my first marathon and fundraising along the way. Receipts for everything.",
    links: ["https://strava.com/athletes/tomaslind"],
    posts: [
      {
        kind: "promise",
        title: "I run a full marathon if we raise $500",
        description:
          "42.2 km, official race, bib number and finish time as proof. Miss the start line and my bond is split between everyone who backed this.",
        goal: 500,
        bondPercent: 10,
        days: 40,
        deliveryDays: 60,
        reviewDays: 5,
      },
      {
        kind: "ask",
        title: "Vet bill for my dog's surgery",
        description:
          "Miso needs a knee operation. The clinic quoted $1,000. All or nothing: if the goal is not reached the surgery is postponed and every dollar goes back.",
        goal: 1000,
        days: 30,
        allOrNothing: true,
      },
      {
        kind: "ask",
        title: "Race entry fee and a train ticket",
        description: "Eighty dollars gets me to the start line. I will post both receipts.",
        goal: 80,
        days: 20,
        allOrNothing: false,
      },
    ],
    stories: [
      { access: "public", text: "14 km before breakfast. Week 6 of 16.", background: "green" },
      {
        access: "supporters",
        minSupport: 10,
        text: "The bib arrived. Start wave C, number 4471. You saw it first.",
        background: "white",
      },
    ],
  },
];

/** Who backs what: `[supporter, creator, post index, usd, option index]`. */
const CONTRIBUTIONS: [string, string, number, number, number?][] = [
  ["sam", "nova", 0, 40, 0],
  ["lena", "nova", 0, 25, 2],
  ["tomas", "nova", 0, 12, 1],
  ["sam", "nova", 0, 8, 4],
  ["lena", "nova", 1, 15, 1],
  ["tomas", "nova", 1, 30, 0],
  ["tomas", "nova", 2, 35],
  ["nova", "sam", 0, 60],
  ["lena", "sam", 0, 45],
  ["tomas", "sam", 1, 34],
  ["nova", "sam", 2, 20],
  ["nova", "lena", 0, 120],
  ["sam", "lena", 0, 75],
  ["tomas", "lena", 1, 18, 0],
  ["nova", "lena", 1, 22, 2],
  ["sam", "lena", 2, 50],
  ["nova", "tomas", 0, 150],
  ["lena", "tomas", 0, 80],
  ["sam", "tomas", 1, 220],
  ["lena", "tomas", 2, 55],
];

/** Direct tips: `[supporter, creator, usd]`. */
const TIPS: [string, string, number][] = [
  ["sam", "nova", 6],
  ["lena", "tomas", 10],
];

const FOLLOWS: [string, string][] = [
  ["sam", "nova"],
  ["lena", "nova"],
  ["tomas", "nova"],
  ["nova", "sam"],
  ["tomas", "sam"],
  ["nova", "lena"],
  ["sam", "lena"],
  ["nova", "tomas"],
  ["lena", "tomas"],
];

/** `[author, creator, post index, text]` */
const COMMENTS: [string, string, number, string][] = [
  ["sam", "nova", 0, "Elden Ring or riot."],
  ["lena", "nova", 0, "Celeste, and no assist mode."],
  ["nova", "sam", 0, "Backed. I will use this on my channel page the day it ships."],
  ["tomas", "sam", 1, "Almost there. Somebody close the gap."],
  ["nova", "lena", 0, "Track 4 preview in your story sold me."],
  ["sam", "tomas", 1, "Get well soon, Miso."],
  ["lena", "tomas", 0, "See you at the finish line."],
];

const LIKES: [string, string, number][] = [
  ["sam", "nova", 0],
  ["lena", "nova", 0],
  ["tomas", "nova", 1],
  ["nova", "sam", 0],
  ["lena", "sam", 0],
  ["nova", "lena", 0],
  ["tomas", "lena", 1],
  ["nova", "tomas", 0],
  ["sam", "tomas", 1],
  ["lena", "tomas", 1],
];

// ---------------------------------------------------------------------------
// Wallets
// ---------------------------------------------------------------------------

async function loadWallets(): Promise<Map<string, KeyPairSigner>> {
  let stored: Record<string, string> = {};
  if (existsSync(WALLETS_FILE)) {
    stored = JSON.parse(readFileSync(WALLETS_FILE, "utf8")) as Record<string, string>;
  }
  let changed = false;
  for (const creator of CREATORS) {
    if (!stored[creator.username]) {
      stored[creator.username] = randomBytes(32).toString("hex");
      changed = true;
    }
  }
  if (changed) {
    mkdirSync(path.dirname(WALLETS_FILE), { recursive: true });
    writeFileSync(WALLETS_FILE, JSON.stringify(stored, null, 2), { mode: 0o600 });
  }
  const wallets = new Map<string, KeyPairSigner>();
  for (const creator of CREATORS) {
    wallets.set(
      creator.username,
      await createKeyPairSignerFromPrivateKeyBytes(fromHex(stored[creator.username]!)),
    );
  }
  return wallets;
}

function clientFor(wallet: KeyPairSigner) {
  return createClient().use(signerPlugin(wallet)).use(solanaRpc({ rpcUrl: RPC_URL, transactionConfig: { version: 0 } }));
}

// ---------------------------------------------------------------------------
// The app's API, used the way a browser uses it
// ---------------------------------------------------------------------------

class AppSession {
  private cookies = new Map<string, string>();

  async request<T>(method: string, route: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = { origin: APP_URL };
    if (this.cookies.size > 0) {
      headers.cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
    }
    if (body !== undefined) headers["content-type"] = "application/json";
    const response = await fetch(`${APP_URL}${route}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(";")[0]!;
      const split = pair.indexOf("=");
      this.cookies.set(pair.slice(0, split), pair.slice(split + 1));
    }
    const data = (await response.json().catch(() => undefined)) as
      | (T & { error?: string })
      | undefined;
    if (!response.ok) {
      throw new Error(`${method} ${route} -> ${response.status} ${data?.error ?? ""}`.trim());
    }
    return data as T;
  }

  /** Sign-In With Solana, with the creator's key standing in for a wallet. */
  async signIn(wallet: KeyPairSigner): Promise<void> {
    const challenge = await this.request<{
      domain: string;
      uri: string;
      nonce: string;
      issuedAt: string;
    }>("GET", "/api/auth/challenge");
    const message = buildSignInMessage({ ...challenge, address: wallet.address });
    const signature = await signBytes(wallet.keyPair.privateKey, new TextEncoder().encode(message));
    await this.request("POST", "/api/auth/verify", {
      address: wallet.address,
      signature: getBase58Decoder().decode(signature),
    });
  }

  /** Uploads a private file the way the story composer does. */
  async uploadPrivate(data: Buffer, contentType: string): Promise<string> {
    return this.upload(data, contentType, "private");
  }

  /** Uploads a public file (an avatar, a post's picture) the way the app does. */
  async uploadPublic(data: Buffer, contentType: string): Promise<string> {
    return this.upload(data, contentType, "public");
  }

  private async upload(data: Buffer, contentType: string, visibility: "public" | "private"): Promise<string> {
    const target = await this.request<{
      key: string;
      upload: { url: string; headers: Record<string, string> };
    }>("POST", "/api/media/upload-url", { contentType, size: data.length, visibility });
    const url = target.upload.url.startsWith("/") ? `${APP_URL}${target.upload.url}` : target.upload.url;
    const response = await fetch(url, {
      method: "PUT",
      headers: target.upload.headers,
      body: new Uint8Array(data),
    });
    if (!response.ok) throw new Error(`upload -> ${response.status}`);
    return target.key;
  }
}

// ---------------------------------------------------------------------------
// Generated story pictures
// ---------------------------------------------------------------------------

type Rgb = [number, number, number];

const PALETTES: Record<NonNullable<SeedStory["picture"]>, { top: Rgb; bottom: Rgb; band: Rgb; sun: Rgb }> = {
  dusk: { top: [0x2a, 0x0f, 0x52], bottom: [0x04, 0x04, 0x07], band: [0xdc, 0x1f, 0xff], sun: [0xff, 0xb3, 0x47] },
  mint: { top: [0x06, 0x2b, 0x24], bottom: [0x04, 0x04, 0x07], band: [0x14, 0xf1, 0x95], sun: [0xf2, 0xf2, 0xf2] },
};

function blend(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** An abstract poster: a night gradient, slanted bands of light and a low sun. */
function storyPicture(name: NonNullable<SeedStory["picture"]>, width: number, height: number): Buffer {
  const palette = PALETTES[name];
  const pixels = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const v = y / height;
      let color = blend(palette.top, palette.bottom, v);
      // Slanted bands, brighter near the top: the same angle as everything else in the app.
      const diagonal = u + v * 0.55;
      if (Math.floor(diagonal * 5) % 2 === 0) color = blend(color, palette.band, 0.5 * (1 - v) ** 1.5);
      const distance = Math.hypot(u - 0.68, (v - 0.3) * (height / width));
      if (distance < 0.2) color = blend(color, palette.sun, 0.9);
      else if (distance < 0.26) color = blend(color, palette.sun, 0.25);
      const index = (y * width + x) * 4;
      pixels[index] = Math.round(color[0]);
      pixels[index + 1] = Math.round(color[1]);
      pixels[index + 2] = Math.round(color[2]);
      pixels[index + 3] = 255;
    }
  }
  return encodePng(width, height, pixels);
}

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------

/** Lamports a wallet needs per thing it creates (account rent, rounded up) plus fees. */
const RENT = {
  profile: 2_400_000n,
  post: 4_400_000n,
  auction: 9_800_000n,
  support: 2_400_000n,
  buffer: 2_000_000n,
};

function log(step: string, detail = ""): void {
  console.log(`${step.padEnd(22)} ${detail}`);
}


// ---------------------------------------------------------------------------
// The showcase: avatars, and posts with pictures at every stage a post goes through
// ---------------------------------------------------------------------------

const AVATARS: Record<string, { colors: [PosterRgb, PosterRgb]; angle: number }> = {
  nova: { colors: [PURPLE, MAGENTA], angle: 0.6 },
  sam: { colors: [BLUE, GREEN], angle: 2.2 },
  lena: { colors: [GREEN, PURPLE], angle: 1.2 },
  tomas: { colors: [GOLD, MAGENTA], angle: 3.6 },
};

type ShowcaseEntry = {
  creator: string;
  post: SeedPost;
  picture: { motif: Motif; width: number; height: number; colors: [PosterRgb, PosterRgb] };
  /** `[supporter, usd, option index]` */
  backers: [string, number, number?][];
  /** Where the post should end up: in review, kept and paid out, or spun by the wheel. */
  stage?: "inReview" | "kept" | "spun";
  proofNote?: string;
};

/** Appended after each creator's first three posts, in this order. */
const SHOWCASE: ShowcaseEntry[] = [
  {
    creator: "sam",
    post: {
      kind: "promise",
      title: "A tip-jar Blink for your stream overlay",
      description:
        "A small open-source overlay: viewers scan or click, tip in USDC, and the overlay shows a thank-you within seconds. Proof is the public repository and a recorded stream using it. Funded early, so I shipped early; the proof is up for review.",
      goal: 30,
      bondPercent: 10,
      days: 12,
      deliveryDays: 10,
      reviewDays: 3,
    },
    picture: { motif: "grid", width: 1200, height: 800, colors: [MAGENTA, PURPLE] },
    backers: [["nova", 20], ["tomas", 10]],
    stage: "inReview",
    proofNote:
      "Shipped: github.com/samokafor/tip-jar-overlay (tag v1.0.0, MIT). Tested on Nova's stream on 27 Nov: 14 tips, the overlay thanked every one within 3 seconds.",
  },
  {
    creator: "lena",
    post: {
      kind: "promise",
      title: "One hour of rain on a tin roof, recorded and released",
      description:
        "Field recording for the tape: a full hour of rain on the shed roof, mastered and free for every supporter. Recorded, accepted by everyone who backed it, and paid out.",
      goal: 20,
      bondPercent: 10,
      days: 12,
      deliveryDays: 7,
      reviewDays: 2,
    },
    picture: { motif: "waves", width: 1080, height: 1350, colors: [BLUE, GREEN] },
    backers: [["nova", 10], ["sam", 10]],
    stage: "kept",
    proofNote:
      "rain-on-tin-60min.flac, 48 kHz / 24 bit, 59:58. Download link sent to every supporter.",
  },
  {
    creator: "nova",
    post: {
      kind: "auction",
      title: "Which snack do I eat live tonight?",
      description:
        "Four snacks, one wheel, chat's money on the line. The more an option has, the longer it survives; the wheel already spun on stream and the result is on-chain.",
      mode: AuctionMode.WheelElimination,
      options: ["Spicy ramen", "Pickled lemons", "Durian candy", "Wasabi peas"],
      viewerOptions: false,
      days: 7,
    },
    picture: { motif: "wheel", width: 1080, height: 1080, colors: [PURPLE, GREEN] },
    backers: [["sam", 6, 0], ["lena", 9, 1], ["tomas", 4, 2]],
    stage: "spun",
  },
  {
    creator: "tomas",
    post: {
      kind: "ask",
      title: "New running shoes after 800 km",
      description:
        "My training pair has 800 km on it and the foam is gone. The race is in nine weeks. All or nothing: if we do not reach $120, every supporter takes their money back.",
      goal: 120,
      days: 21,
      allOrNothing: true,
    },
    picture: { motif: "hills", width: 1350, height: 1080, colors: [PURPLE, GREEN] },
    backers: [["lena", 25], ["nova", 15]],
  },
  {
    creator: "sam",
    post: {
      kind: "ask",
      title: "A second monitor for streaming code",
      description:
        "Coding streams with one screen means viewers watch me alt-tab. A second monitor keeps the editor on stream and chat on the side. Whatever comes in goes to the monitor.",
      goal: 150,
      days: 30,
      allOrNothing: false,
    },
    picture: { motif: "rays", width: 1200, height: 900, colors: [PURPLE, GOLD] },
    backers: [["nova", 15]],
  },
];

type ShowcaseContext = {
  wallet: (name: string) => KeyPairSigner;
  session: (name: string) => AppSession;
  deployer: Awaited<ReturnType<typeof createDeployerClient>>;
};

async function showcase({ wallet, session, deployer }: ShowcaseContext): Promise<void> {
  const rpc = deployer.rpc;

  // -- avatars: generated, uploaded once ---------------------------------------
  for (const creator of CREATORS) {
    const name = creator.username;
    const current = await session(name).request<{ profile: { avatarUrl: string | null } }>(
      "GET",
      `/api/profiles/${name}`,
    );
    if (current.profile.avatarUrl) continue;
    const look = AVATARS[name]!;
    const avatarKey = await session(name).uploadPublic(avatar(512, look.colors[0], look.colors[1], look.angle), "image/png");
    await session(name).request("PUT", "/api/me", { avatarKey });
    log("avatar", `@${name}`);
  }

  // -- money for the new posts and their backers -------------------------------
  for (const name of ["nova", "sam", "lena", "tomas"]) {
    const address = wallet(name).address;
    const { value: sol } = await rpc.getBalance(address).send();
    if (sol < 60_000_000n) {
      await sendAndConfirm(deployer, [
        getTransferSolInstruction({ source: deployer.payer, destination: address, amount: lamports(80_000_000n - sol) }),
      ]);
      log("funded", `@${name} with SOL`);
    }
    const token = await fetchMaybeToken(rpc, await usdcAta(address));
    if (!token.exists || token.data.amount < usdc(150)) {
      await sendAndConfirm(deployer, await actions.claimFaucet(deployer.payer, address)).catch(() => undefined);
    }
  }

  // -- the posts ---------------------------------------------------------------
  const nextIndex = new Map<string, number>();
  const now = Math.floor(Date.now() / 1000);
  for (const entry of SHOWCASE) {
    const name = entry.creator;
    const author = wallet(name);
    const index = nextIndex.get(name) ?? CREATORS.find((creator) => creator.username === name)!.posts.length;
    nextIndex.set(name, index + 1);
    const address = await postPda(author.address, BigInt(index));
    const existing = await fetchMaybePost(rpc, address);
    if (!existing.exists) {
      const { motif, width, height, colors } = entry.picture;
      const key = await session(name).uploadPublic(poster(motif, width, height, colors[0], colors[1]), "image/png");
      const { contentHash } = await session(name).request<{ contentHash: string }>("POST", "/api/content", {
        description: entry.post.description,
        media: [{ key, kind: "image", width, height }],
      });
      const post = entry.post;
      const base = {
        postId: BigInt(index),
        title: post.title,
        contentHash: fromHex(contentHash),
        deadlineTs: BigInt(now + post.days * DAY),
      };
      const built =
        post.kind === "ask"
          ? await actions.createAsk(author, {
              ...base,
              goalAmount: usdc(post.goal),
              fundingMode: post.allOrNothing ? FundingMode.AllOrNothing : FundingMode.KeepWhatYouRaise,
            })
          : post.kind === "promise"
            ? await actions.createPromise(author, {
                ...base,
                goalAmount: usdc(post.goal),
                bondAmount: usdc((post.goal * post.bondPercent) / 100),
                deliverySecs: BigInt(post.deliveryDays * DAY),
                reviewSecs: BigInt(post.reviewDays * DAY),
              })
            : await actions.createAuction(author, {
                ...base,
                mode: post.mode,
                options: post.options,
                allowViewerOptions: post.viewerOptions,
                minContribution: usdc(1),
                newOptionMin: usdc(5),
              });
      await sendAndConfirm(clientFor(author), built.instructions);
      log(post.kind, `@${name}: ${post.title} (with a picture)`);
    }

    for (const [supporter, amount, option] of entry.backers) {
      const contribution = await fetchMaybeContribution(rpc, await contributionPda(address, wallet(supporter).address));
      if (contribution.exists) continue;
      const state = await fetchMaybePost(rpc, address);
      if (!state.exists || state.data.status !== PostStatus.Active) break;
      await sendAndConfirm(
        clientFor(wallet(supporter)),
        await actions.contribute(
          wallet(supporter),
          { address, creator: author.address },
          usdc(amount),
          option === undefined ? undefined : { index: option },
        ),
      );
      log("backed", `@${supporter} -> ${entry.post.title}: $${amount}`);
    }

    if (entry.stage === "inReview" || entry.stage === "kept") {
      let state = await fetchMaybePost(rpc, address);
      const proven = state.exists && /[1-9a-f]/.test(Buffer.from(state.data.proofHash).toString("hex"));
      if (state.exists && !proven && entry.proofNote) {
        const hash = createHash("sha256").update(entry.proofNote.trim()).digest();
        await session(name).request("POST", `/api/proofs/${address}`, {
          note: entry.proofNote.trim(),
          sha256: hash.toString("hex"),
        });
        await sendAndConfirm(clientFor(author), await actions.submitProof(author, address, new Uint8Array(hash)));
        log("proof", `@${name}: ${entry.post.title}`);
      }
      if (entry.stage === "kept") {
        for (const [supporter] of entry.backers) {
          const contribution = await fetchMaybeContribution(rpc, await contributionPda(address, wallet(supporter).address));
          if (!contribution.exists || contribution.data.approved) continue;
          await sendAndConfirm(clientFor(wallet(supporter)), await actions.approveProof(wallet(supporter), address));
          log("approved", `@${supporter}: ${entry.post.title}`);
        }
        state = await fetchMaybePost(rpc, address);
        if (state.exists && state.data.status !== PostStatus.Paid) {
          await sendAndConfirm(clientFor(author), await actions.claim(author, address)).catch((error: unknown) =>
            log("claim later", String(error).slice(0, 80)),
          );
          log("paid out", `@${name}: ${entry.post.title}`);
        }
      }
    }

    if (entry.stage === "spun") {
      let state = await fetchMaybePost(rpc, address);
      if (state.exists && state.data.status === PostStatus.Active) {
        await sendAndConfirm(clientFor(author), await actions.spinWheel(author, address));
        log("spin", `@${name}: waiting for the VRF oracle`);
      }
      for (let attempt = 0; attempt < 45; attempt++) {
        state = await fetchMaybePost(rpc, address);
        if (!state.exists || state.data.status !== PostStatus.Spinning) break;
        await sleep(2_000);
      }
      if (state.exists && state.data.status === PostStatus.Succeeded) {
        await sendAndConfirm(clientFor(author), await actions.claim(author, address)).catch(() => undefined);
        log("wheel", `@${name}: settled and paid out`);
      } else if (state.exists && state.data.status === PostStatus.Spinning) {
        log("wheel", "the oracle has not answered yet; run the showcase again later");
      }
    }
  }
}

async function main(): Promise<void> {
  const wallets = await loadWallets();
  const wallet = (name: string) => wallets.get(name)!;
  const deployer = await createDeployerClient();
  const rpc = deployer.rpc;

  // The app must be reachable before anything is spent.
  await fetch(`${APP_URL}/api/config`).then(
    (response) => {
      if (!response.ok) throw new Error(`${APP_URL} answered ${response.status}`);
    },
    () => {
      throw new Error(`The app is not reachable at ${APP_URL}. Start it (pnpm dev) or set SEED_APP_URL.`);
    },
  );
  log("app", APP_URL);

  const sessions = new Map<string, AppSession>();
  for (const creator of CREATORS) {
    const session = new AppSession();
    await session.signIn(wallet(creator.username));
    sessions.set(creator.username, session);
  }
  const session = (name: string) => sessions.get(name)!;

  if (showcaseOnly) {
    await showcase({ wallet, session, deployer });
    return;
  }

  if (!storiesOnly) {
    // -- 1. what exists already ------------------------------------------------
    const postCounts = new Map<string, number>();
    for (const creator of CREATORS) {
      const profile = await fetchMaybeProfile(rpc, await profilePda(wallet(creator.username).address));
      postCounts.set(creator.username, profile.exists ? Number(profile.data.postCount) : -1);
    }

    const missingContributions: typeof CONTRIBUTIONS = [];
    for (const entry of CONTRIBUTIONS) {
      const [supporter, creator, index] = entry;
      const post = await postPda(wallet(creator).address, BigInt(index));
      const existing = await fetchMaybeContribution(
        rpc,
        await contributionPda(post, wallet(supporter).address),
      );
      if (!existing.exists) missingContributions.push(entry);
    }

    // -- 2. fund ---------------------------------------------------------------
    for (const creator of CREATORS) {
      const name = creator.username;
      const address = wallet(name).address;
      const count = postCounts.get(name)!;
      const missingPosts = creator.posts.slice(Math.max(count, 0));
      const supports = missingContributions.filter((entry) => entry[0] === name);
      const tips = count === -1 ? TIPS.filter((entry) => entry[0] === name) : [];

      const solNeeded =
        (count === -1 ? RENT.profile : 0n) +
        missingPosts.reduce(
          (sum, post) => sum + (post.kind === "auction" ? RENT.auction : RENT.post),
          0n,
        ) +
        BigInt(supports.length + tips.length) * RENT.support +
        RENT.buffer;
      const usdcNeeded =
        missingPosts.reduce(
          (sum, post) =>
            sum + (post.kind === "promise" ? usdc((post.goal * post.bondPercent) / 100) : 0n),
          0n,
        ) +
        supports.reduce((sum, entry) => sum + usdc(entry[3]), 0n) +
        tips.reduce((sum, entry) => sum + usdc(entry[2]), 0n);

      const [{ value: sol }, token] = await Promise.all([
        rpc.getBalance(address).send(),
        fetchMaybeToken(rpc, await usdcAta(address)),
      ]);
      const tokens = token.exists ? token.data.amount : 0n;
      const instructions = [];
      const nothingToDo = missingPosts.length === 0 && supports.length === 0 && count !== -1;
      if (!nothingToDo && sol < solNeeded) {
        instructions.push(
          getTransferSolInstruction({
            source: deployer.payer,
            destination: address,
            amount: lamports(solNeeded - sol),
          }),
        );
      }
      if (tokens < usdcNeeded) instructions.push(...(await actions.claimFaucet(deployer.payer, address)));
      if (instructions.length > 0) {
        await sendAndConfirm(deployer, instructions);
        log("funded", `@${name}`);
      }
    }

    // -- 3. profiles -----------------------------------------------------------
    for (const creator of CREATORS) {
      const name = creator.username;
      if (postCounts.get(name) === -1) {
        await sendAndConfirm(clientFor(wallet(name)), 
          await actions.createProfile(wallet(name), name),
        );
        postCounts.set(name, 0);
        log("profile", `@${name}`);
      }
      await session(name).request("PUT", "/api/me", {
        displayName: creator.displayName,
        bio: creator.bio,
        links: creator.links,
      });
    }

    // -- 4. posts --------------------------------------------------------------
    const now = Math.floor(Date.now() / 1000);
    for (const creator of CREATORS) {
      const name = creator.username;
      const author = wallet(name);
      const client = clientFor(author);
      for (const [index, post] of creator.posts.entries()) {
        // Content first: its hash is what the transaction commits to. Posting it again for a
        // post that already exists simply restores the description in a new database.
        const { contentHash } = await session(name).request<{ contentHash: string }>(
          "POST",
          "/api/content",
          { description: post.description, media: [] },
        );
        if (index < postCounts.get(name)!) continue;

        const base = {
          postId: BigInt(index),
          title: post.title,
          contentHash: fromHex(contentHash),
          deadlineTs: BigInt(now + post.days * DAY),
        };
        const built =
          post.kind === "ask"
            ? await actions.createAsk(author, {
                ...base,
                goalAmount: usdc(post.goal),
                fundingMode: post.allOrNothing
                  ? FundingMode.AllOrNothing
                  : FundingMode.KeepWhatYouRaise,
              })
            : post.kind === "promise"
              ? await actions.createPromise(author, {
                  ...base,
                  goalAmount: usdc(post.goal),
                  bondAmount: usdc((post.goal * post.bondPercent) / 100),
                  deliverySecs: BigInt(post.deliveryDays * DAY),
                  reviewSecs: BigInt(post.reviewDays * DAY),
                })
              : await actions.createAuction(author, {
                  ...base,
                  mode: post.mode,
                  options: post.options,
                  allowViewerOptions: post.viewerOptions,
                  minContribution: usdc(1),
                  newOptionMin: usdc(5),
                });
        await sendAndConfirm(client, built.instructions);
        log(post.kind, `@${name}: ${post.title}`);
      }
    }

    // -- 5. support ------------------------------------------------------------
    for (const [supporter, creator, index, amount, option] of missingContributions) {
      const post = await postPda(wallet(creator).address, BigInt(index));
      await sendAndConfirm(clientFor(wallet(supporter)), 
        await actions.contribute(
          wallet(supporter),
          { address: post, creator: wallet(creator).address },
          usdc(amount),
          option === undefined ? undefined : { index: option },
        ),
      );
      log("backed", `@${supporter} -> @${creator} #${index}: $${amount}`);
    }

    for (const [supporter, creator, amount] of TIPS) {
      const profile = await fetchMaybeProfile(rpc, await profilePda(wallet(creator).address));
      // Tips add up, so they are only sent on the first run (while the creator has none).
      if (profile.exists && profile.data.totalTips > 0n) continue;
      await sendAndConfirm(clientFor(wallet(supporter)), 
        await actions.tip(wallet(supporter), wallet(creator).address, usdc(amount)),
      );
      log("tipped", `@${supporter} -> @${creator}: $${amount}`);
    }

    // -- 6. social -------------------------------------------------------------
    for (const [follower, followee] of FOLLOWS) {
      await session(follower).request("POST", "/api/follow", {
        wallet: wallet(followee).address,
        follow: true,
      });
    }
    for (const [author, creator, index] of LIKES) {
      const post = await postPda(wallet(creator).address, BigInt(index));
      await session(author).request("POST", `/api/posts/${post}/like`, { liked: true });
    }
    for (const [author, creator, index, body] of COMMENTS) {
      const post = await postPda(wallet(creator).address, BigInt(index));
      const existing = await session(author).request<{ comments: { body: string }[] }>(
        "GET",
        `/api/posts/${post}/comments`,
      );
      if (existing.comments.some((comment) => comment.body === body)) continue;
      await session(author).request("POST", `/api/posts/${post}/comments`, { body });
    }
    log("social", "follows, likes and comments are in place");

    await showcase({ wallet, session, deployer });
  }

  // -- 7. stories (they live for 24 hours, so this part is worth re-running) -----
  for (const creator of CREATORS) {
    const name = creator.username;
    const active = await session(name).request<{ stories: unknown[] }>(
      "GET",
      `/api/stories?creator=${wallet(name).address}`,
    );
    if (active.stories.length > 0) continue;
    for (const story of creator.stories) {
      const access = {
        access: story.access,
        minSupport: story.minSupport ? usdc(story.minSupport).toString() : undefined,
      };
      if (story.picture) {
        const mediaKey = await session(name).uploadPrivate(
          storyPicture(story.picture, 720, 1280),
          "image/png",
        );
        const preview = `data:image/png;base64,${storyPicture(story.picture, 18, 32).toString("base64")}`;
        await session(name).request("POST", "/api/stories", { kind: "image", mediaKey, preview, ...access });
      } else {
        await session(name).request("POST", "/api/stories", {
          kind: "text",
          body: story.text,
          background: story.background,
          ...access,
        });
      }
    }
    log("stories", `@${name}: ${creator.stories.length}`);
  }

  console.log("\nCreators:");
  for (const creator of CREATORS) {
    console.log(`  ${APP_URL}/u/${creator.username}  ${wallet(creator.username).address}`);
  }
}

await main();
