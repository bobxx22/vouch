import "server-only";

import type { Address } from "@solana/kit";

import type { ProfileDto } from "@/lib/shared/types";

import { getProfile, invalidateChainCache } from "./chain";
import { query, queryOne } from "./db";
import { loadProfileRows, toAuthor } from "./mappers";

export async function getProfileDto(wallet: Address): Promise<ProfileDto> {
  const [chainProfile, rows, followers, following] = await Promise.all([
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
  await query(
    `insert into profiles (wallet, username, display_name, bio, avatar_key, links, updated_at)
     values ($1, $2, $3, $4, $5, $6::jsonb, now())
     on conflict (wallet) do update set
       username = excluded.username,
       display_name = excluded.display_name,
       bio = excluded.bio,
       avatar_key = excluded.avatar_key,
       links = excluded.links,
       updated_at = now()`,
    [
      wallet,
      chainProfile?.username ?? null,
      pick(edit.displayName, current?.display_name ?? null),
      pick(edit.bio, current?.bio ?? null),
      pick(edit.avatarKey, current?.avatar_key ?? null),
      JSON.stringify(pick(edit.links, Array.isArray(current?.links) ? current.links : [])),
    ],
  );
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
