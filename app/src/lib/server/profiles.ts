import "server-only";

import type { Address } from "@solana/kit";

import type { ProfileDto } from "@/lib/shared/types";

import { containsPattern, normalizeSearch } from "@/lib/shared/search";
import type { PersonDto } from "@/lib/shared/types";

import { closedWallets, isClosed } from "./accounts";
import { getProfile, invalidateChainCache, listProfiles } from "./chain";
import { query, queryOne } from "./db";
import { loadAuthors, loadProfileRows, toAuthor } from "./mappers";
import { profileSearchText } from "./schema";

export async function getProfileDto(wallet: Address): Promise<ProfileDto> {
  const [chainProfile, rows, followers, following, closed] = await Promise.all([
    getProfile(wallet),
    loadProfileRows([wallet]),
    queryOne<{ total: number | string }>(
      "select count(*) as total from follows where followee = $1",
      [wallet],
    ),
    queryOne<{ total: number | string }>(
      "select count(*) as total from follows where follower = $1",
      [wallet],
    ),
    isClosed(wallet),
  ]);
  const row = rows.get(wallet);
  const links = Array.isArray(row?.links)
    ? (row.links as unknown[]).filter((link): link is string => typeof link === "string")
    : [];
  return {
    ...toAuthor(wallet, chainProfile, row),
    bio: row?.bio ?? null,
    links,
    onChain: Boolean(chainProfile),
    createdTs: Number(chainProfile?.createdTs ?? 0n),
    postCount: Number(chainProfile?.postCount ?? 0n),
    totalReceived: (chainProfile?.totalReceived ?? 0n).toString(),
    totalTips: (chainProfile?.totalTips ?? 0n).toString(),
    asksFunded: chainProfile?.asksFunded ?? 0,
    promisesKept: chainProfile?.promisesKept ?? 0,
    promisesBroken: chainProfile?.promisesBroken ?? 0,
    auctionsHeld: chainProfile?.auctionsHeld ?? 0,
    followers: Number(followers?.total ?? 0),
    following: Number(following?.total ?? 0),
    closed,
  };
}

export type ProfileEdit = {
  displayName?: string | null;
  bio?: string | null;
  avatarKey?: string | null;
  links?: string[];
};

/** Updates the off-chain part of a profile. The username is copied from the chain, never set here. */
export async function saveProfile(wallet: Address, edit: ProfileEdit): Promise<void> {
  invalidateChainCache(`profile:${wallet}`);
  const chainProfile = await getProfile(wallet);
  const current = await queryOne<{
    display_name: string | null;
    bio: string | null;
    avatar_key: string | null;
    links: unknown;
  }>("select display_name, bio, avatar_key, links from profiles where wallet = $1", [wallet]);

  const pick = <T>(next: T | undefined, previous: T): T => (next === undefined ? previous : next);
  const username = chainProfile?.username ?? null;
  const displayName = pick(edit.displayName, current?.display_name ?? null);
  await query(
    `insert into profiles (wallet, username, display_name, bio, avatar_key, links, search_text, updated_at)
     values ($1, $2, $3, $4, $5, $6::text::jsonb, $7, now())
     on conflict (wallet) do update set
       username = excluded.username,
       display_name = excluded.display_name,
       bio = excluded.bio,
       avatar_key = excluded.avatar_key,
       links = excluded.links,
       search_text = excluded.search_text,
       updated_at = now()`,
    [
      wallet,
      username,
      displayName,
      pick(edit.bio, current?.bio ?? null),
      pick(edit.avatarKey, current?.avatar_key ?? null),
      JSON.stringify(pick(edit.links, Array.isArray(current?.links) ? current.links : [])),
      profileSearchText(username, displayName),
    ],
  );
}

/** How many people a search returns at most. */
const PEOPLE_LIMIT = 30;

/**
 * People whose @username or display name contains the query. Usernames come from the chain
 * (every claimed name, edited profile or not); display names from the database, matched with
 * one parameterised LIKE on the folded copy. Exact and leading matches come first.
 */
export async function searchPeople(search: string): Promise<PersonDto[]> {
  const needle = normalizeSearch(search.replace(/^\s*@/, ""));
  if (!needle) return [];
  const [chainProfiles, rows] = await Promise.all([
    listProfiles(),
    query<{ wallet: string }>(
      `select wallet from profiles where search_text like $1 escape '\\' limit 200`,
      [containsPattern(needle)],
    ),
  ]);
  const wallets = new Set(rows.map((row) => row.wallet));
  for (const [wallet, profile] of chainProfiles) {
    if (normalizeSearch(profile.username).includes(needle)) wallets.add(wallet);
  }
  // Closed accounts are not found, whoever searches.
  for (const wallet of await closedWallets()) wallets.delete(wallet);
  if (wallets.size === 0) return [];

  const list = [...wallets];
  const [authors, details, followers] = await Promise.all([
    loadAuthors(list),
    loadProfileRows(list),
    query<{ followee: string; total: number | string }>(
      `select followee, count(*) as total from follows where followee in (${list
        .map((_, i) => `$${i + 1}`)
        .join(", ")}) group by followee`,
      list,
    ),
  ]);
  const followerCount = new Map(followers.map((row) => [row.followee, Number(row.total)]));

  const rank = (person: PersonDto): number => {
    const username = normalizeSearch(person.username ?? "");
    const name = normalizeSearch(person.displayName ?? "");
    if (username === needle) return 0;
    if (username.startsWith(needle)) return 1;
    if (name.startsWith(needle) || name.includes(` ${needle}`)) return 2;
    return 3;
  };
  return list
    .map(
      (wallet): PersonDto => ({
        ...authors.get(wallet)!,
        bio: details.get(wallet)?.bio ?? null,
        onChain: chainProfiles.has(wallet),
        followers: followerCount.get(wallet) ?? 0,
      }),
    )
    .sort((a, b) => rank(a) - rank(b) || b.followers - a.followers || (a.username ?? "").localeCompare(b.username ?? ""))
    .slice(0, PEOPLE_LIMIT);
}

export async function setFollow(follower: Address, followee: Address, follow: boolean): Promise<void> {
  if (follow) {
    await query(
      "insert into follows (follower, followee) values ($1, $2) on conflict do nothing",
      [follower, followee],
    );
  } else {
    await query("delete from follows where follower = $1 and followee = $2", [follower, followee]);
  }
}

export async function isFollowing(follower: string, followee: string): Promise<boolean> {
  const row = await queryOne("select 1 as yes from follows where follower = $1 and followee = $2", [
    follower,
    followee,
  ]);
  return Boolean(row);
}

export async function listFollowing(follower: string): Promise<string[]> {
  const rows = await query<{ followee: string }>(
    "select followee from follows where follower = $1",
    [follower],
  );
  return rows.map((row) => row.followee);
}
