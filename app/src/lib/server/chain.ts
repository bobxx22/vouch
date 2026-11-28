import "server-only";

import {
  type Address,
  type Base58EncodedBytes,
  createSolanaRpc,
  type Decoder,
  getBase58Decoder,
  getBase64Encoder,
  type ReadonlyUint8Array,
} from "@solana/kit";

import {
  type Auction,
  AUCTION_DISCRIMINATOR,
  type Contribution,
  CONTRIBUTION_DISCRIMINATOR,
  fetchMaybeAuction,
  fetchMaybeContribution,
  fetchMaybeGlobalConfig,
  fetchMaybePost,
  fetchMaybeProfile,
  fetchMaybeSupporterStats,
  fetchMaybeUsernameRecord,
  getAuctionDecoder,
  getContributionDecoder,
  getPostDecoder,
  getProfileDecoder,
  getSupporterStatsDecoder,
  type GlobalConfig,
  type Post,
  POST_DISCRIMINATOR,
  PostKind,
  type Profile,
  PROFILE_DISCRIMINATOR,
  SUPPORTER_STATS_DISCRIMINATOR,
  type SupporterStats,
} from "@/generated/vouch";
import { PROGRAM_ADDRESS } from "@/lib/solana/deployment";
import {
  auctionPda,
  configPda,
  contributionPda,
  profilePda,
  supporterStatsPda,
  usernamePda,
} from "@/lib/solana/pdas";

import { SERVER_RPC_URL } from "./env";

/**
 * Server-side reads of program accounts.
 *
 * The chain is the source of truth for posts, money and supporter totals. Lists come from
 * `getProgramAccounts` with discriminator/memcmp filters and are cached for a few seconds, so
 * a busy feed costs one RPC call per interval rather than one per visitor.
 */

export const rpc = createSolanaRpc(SERVER_RPC_URL);

// ---------------------------------------------------------------------------
// Tiny TTL cache with in-flight de-duplication
// ---------------------------------------------------------------------------

type Entry = { expires: number; value: Promise<unknown> };
const globalForCache = globalThis as unknown as { __vouchChainCache?: Map<string, Entry> };
const cache = (globalForCache.__vouchChainCache ??= new Map<string, Entry>());

/** Keys come from request parameters (addresses, usernames), so the map must stay bounded. */
const MAX_CACHE_ENTRIES = 5_000;

export function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expires > now) return hit.value as Promise<T>;
  if (cache.size >= MAX_CACHE_ENTRIES) {
    for (const [name, entry] of cache) if (entry.expires <= now) cache.delete(name);
    if (cache.size >= MAX_CACHE_ENTRIES) cache.clear();
  }
  const value = load().catch((error) => {
    cache.delete(key);
    throw error;
  });
  cache.set(key, { expires: now + ttlMs, value });
  return value;
}

/** Drops cached reads after the app knows something changed (e.g. right after a transaction). */
export function invalidateChainCache(prefix?: string): void {
  if (!prefix) {
    cache.clear();
    return;
  }
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
}

// ---------------------------------------------------------------------------
// getProgramAccounts helpers
// ---------------------------------------------------------------------------

const base58 = getBase58Decoder();
const base64 = getBase64Encoder();

type MemcmpFilter = {
  memcmp: { offset: bigint; bytes: Base58EncodedBytes; encoding: "base58" };
};

function bytesFilter(offset: number, bytes: ReadonlyUint8Array): MemcmpFilter {
  return {
    memcmp: {
      offset: BigInt(offset),
      bytes: base58.decode(bytes) as Base58EncodedBytes,
      encoding: "base58",
    },
  };
}

function addressFilter(offset: number, value: Address): MemcmpFilter {
  return {
    memcmp: {
      offset: BigInt(offset),
      bytes: value as unknown as Base58EncodedBytes,
      encoding: "base58",
    },
  };
}

export type Keyed<T> = { address: Address; data: T };

async function listAccounts<T>(
  discriminator: ReadonlyUint8Array,
  decoder: Decoder<T>,
  extraFilters: MemcmpFilter[] = [],
): Promise<Keyed<T>[]> {
  const accounts = await rpc
    .getProgramAccounts(PROGRAM_ADDRESS, {
      encoding: "base64",
      commitment: "confirmed",
      filters: [bytesFilter(0, discriminator), ...extraFilters],
    })
    .send();
  const out: Keyed<T>[] = [];
  for (const { pubkey, account } of accounts) {
    try {
      out.push({ address: pubkey, data: decoder.decode(base64.encode(account.data[0])) });
    } catch {
      // An account that does not decode is skipped rather than failing the whole list.
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

export function listPosts(): Promise<Keyed<Post>[]> {
  return cached("posts", 3_000, () => listAccounts(POST_DISCRIMINATOR, getPostDecoder()));
}

/** Auction state keyed by post address. */
export function listAuctions(): Promise<Map<string, Auction>> {
  return cached("auctions", 3_000, async () => {
    const auctions = await listAccounts(AUCTION_DISCRIMINATOR, getAuctionDecoder());
    return new Map(auctions.map((auction) => [auction.data.post as string, auction.data]));
  });
}

/** On-chain profiles keyed by wallet. */
export function listProfiles(): Promise<Map<string, Profile>> {
  return cached("profiles", 10_000, async () => {
    const profiles = await listAccounts(PROFILE_DISCRIMINATOR, getProfileDecoder());
    return new Map(profiles.map((profile) => [profile.data.authority as string, profile.data]));
  });
}

/** Everyone who contributed to a post (and was not refunded). */
export function listContributions(post: Address): Promise<Keyed<Contribution>[]> {
  return cached(`contributions:${post}`, 3_000, () =>
    listAccounts(CONTRIBUTION_DISCRIMINATOR, getContributionDecoder(), [addressFilter(8, post)]),
  );
}

/** Every open contribution of a wallet, across posts. */
export function listContributionsBy(supporter: Address): Promise<Keyed<Contribution>[]> {
  return cached(`contributions-by:${supporter}`, 3_000, () =>
    listAccounts(CONTRIBUTION_DISCRIMINATOR, getContributionDecoder(), [
      addressFilter(40, supporter),
    ]),
  );
}

/** Lifetime supporters of a creator. */
export function listSupporters(creator: Address): Promise<Keyed<SupporterStats>[]> {
  return cached(`supporters:${creator}`, 5_000, () =>
    listAccounts(SUPPORTER_STATS_DISCRIMINATOR, getSupporterStatsDecoder(), [
      addressFilter(8, creator),
    ]),
  );
}

/** Every creator a wallet has supported, with its lifetime totals. */
export function listSupportOf(supporter: Address): Promise<Keyed<SupporterStats>[]> {
  return listAccounts(SUPPORTER_STATS_DISCRIMINATOR, getSupporterStatsDecoder(), [
    addressFilter(40, supporter),
  ]);
}

// ---------------------------------------------------------------------------
// Single accounts
// ---------------------------------------------------------------------------

export type PostWithAuction = { address: Address; post: Post; auction?: Auction };

export function getPost(address: Address): Promise<PostWithAuction | undefined> {
  return cached(`post:${address}`, 1_000, async () => {
    const account = await fetchMaybePost(rpc, address, { commitment: "confirmed" });
    if (!account.exists) return undefined;
    let auction: Auction | undefined;
    if (account.data.kind === PostKind.Auction) {
      const auctionAccount = await fetchMaybeAuction(rpc, await auctionPda(address), {
        commitment: "confirmed",
      });
      if (auctionAccount.exists) auction = auctionAccount.data;
    }
    return { address, post: account.data, auction };
  });
}

export function getConfig(): Promise<GlobalConfig | undefined> {
  return cached("config", 30_000, async () => {
    const account = await fetchMaybeGlobalConfig(rpc, await configPda());
    return account.exists ? account.data : undefined;
  });
}

export async function getProfile(wallet: Address): Promise<Profile | undefined> {
  return cached(`profile:${wallet}`, 3_000, async () => {
    const account = await fetchMaybeProfile(rpc, await profilePda(wallet), {
      commitment: "confirmed",
    });
    return account.exists ? account.data : undefined;
  });
}

/** Recent transactions of an account, newest first (cached briefly: it is one RPC call each). */
export async function getRecentSignatures(account: Address) {
  return cached(`signatures:${account}`, 5_000, () =>
    rpc.getSignaturesForAddress(account, { limit: 15, commitment: "confirmed" }).send(),
  );
}

/** Resolves `@username` to a wallet through the on-chain username record. */
export async function resolveUsername(username: string): Promise<Address | undefined> {
  if (!/^[a-z0-9_]{3,20}$/.test(username)) return undefined;
  return cached(`username:${username}`, 30_000, async () => {
    const account = await fetchMaybeUsernameRecord(rpc, await usernamePda(username));
    return account.exists ? account.data.authority : undefined;
  });
}

/**
 * Lifetime support from `supporter` to `creator`, in base units. This is the number story
 * gating relies on, read fresh (no cache) because it decides access.
 */
export async function getSupportTotal(creator: Address, supporter: Address): Promise<bigint> {
  const account = await fetchMaybeSupporterStats(
    rpc,
    await supporterStatsPda(creator, supporter),
    { commitment: "confirmed" },
  );
  return account.exists ? account.data.totalAmount : 0n;
}

/** What `supporter` currently has in `post`'s escrow, read fresh. */
export async function getContribution(
  post: Address,
  supporter: Address,
): Promise<Contribution | undefined> {
  const account = await fetchMaybeContribution(rpc, await contributionPda(post, supporter), {
    commitment: "confirmed",
  });
  return account.exists ? account.data : undefined;
}
