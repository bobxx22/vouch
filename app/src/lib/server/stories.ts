import "server-only";

import { randomUUID } from "node:crypto";

import { type Address, isAddress } from "@solana/kit";

import { OverlaySchema, type StoryOverlay } from "@/lib/shared/story-overlay";
import type { StoryAccess, StoryDto, StoryTrayItem } from "@/lib/shared/types";

import { blockedBy } from "./blocks";
import { getContribution, getSupportTotal } from "./chain";
import { query, queryOne } from "./db";
import { loadAuthors } from "./mappers";
import { isFollowing, listFollowing } from "./profiles";
import { signedUrl } from "./storage";

/**
 * Stories and their gating.
 *
 * Story media is always stored privately. Whether a viewer may open a story is decided here,
 * on the server, and for supporter-gated stories the decision is a fresh on-chain read:
 * the `SupporterStats` account for (creator, viewer) must hold at least the story's threshold.
 * Only then does the server hand out a short-lived signed link to the file.
 */

const STORY_TTL_HOURS = 24;
const MEDIA_LINK_TTL_SECS = 5 * 60;

type StoryRow = {
  id: string;
  creator: string;
  kind: "image" | "video" | "text";
  media_key: string | null;
  preview: string | null;
  body: string | null;
  background: string | null;
  access: StoryAccess;
  min_support: string | number | bigint;
  post: string | null;
  overlay: unknown;
  created_at: string | Date;
  expires_at: string | Date;
};

export type NewStory = {
  kind: "image" | "video" | "text";
  mediaKey?: string;
  preview?: string;
  body?: string;
  background?: string;
  access: StoryAccess;
  minSupport?: string;
  post?: string;
  overlay?: StoryOverlay;
};

export async function createStory(creator: Address, story: NewStory): Promise<string> {
  const id = randomUUID();
  const expires = new Date(Date.now() + STORY_TTL_HOURS * 60 * 60 * 1000);
  await query(
    `insert into stories (id, creator, kind, media_key, preview, body, background, access, min_support, post, overlay, expires_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::text::jsonb, $12)`,
    [
      id,
      creator,
      story.kind,
      story.mediaKey ?? null,
      story.preview ?? null,
      story.body ?? null,
      story.background ?? null,
      story.access,
      story.minSupport ?? "0",
      story.post ?? null,
      story.overlay ? JSON.stringify(story.overlay) : null,
      expires.toISOString(),
    ],
  );
  return id;
}

export async function deleteStory(creator: Address, id: string): Promise<void> {
  await query("delete from stories where id = $1 and creator = $2", [id, creator]);
}

/** What the viewer has proven about their relation to a creator. Computed once per request. */
type ViewerStanding = {
  isCreator: boolean;
  follows: boolean;
  /** Lifetime on-chain support, base units. */
  support: bigint;
};

async function standingOf(creator: string, viewer: string | undefined): Promise<ViewerStanding> {
  if (!viewer || !isAddress(viewer) || !isAddress(creator)) {
    return { isCreator: false, follows: false, support: 0n };
  }
  if (viewer === creator) return { isCreator: true, follows: true, support: 0n };
  const [follows, support] = await Promise.all([
    isFollowing(viewer, creator),
    getSupportTotal(creator, viewer),
  ]);
  return { isCreator: false, follows, support };
}

async function canOpen(row: StoryRow, viewer: string | undefined, standing: ViewerStanding) {
  if (standing.isCreator) return true;
  switch (row.access) {
    case "public":
      return true;
    case "followers":
      return standing.follows;
    case "supporters":
      return standing.support >= BigInt(row.min_support);
    case "post_donors": {
      if (!viewer || !row.post || !isAddress(viewer) || !isAddress(row.post)) return false;
      const contribution = await getContribution(row.post, viewer);
      return Boolean(contribution && contribution.amount > 0n);
    }
  }
}

/**
 * The stored layers, read back. A row that does not pass the schema (written by an older
 * version, or edited by hand) is shown without layers rather than with something unchecked.
 */
function readOverlay(value: unknown): StoryOverlay | null {
  if (value === null || value === undefined) return null;
  let parsed: unknown = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return null;
    }
  }
  const result = OverlaySchema.safeParse(parsed);
  return result.success ? result.data : null;
}

function iso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

/** Active stories of one creator, with locked ones reduced to their preview. */
export async function listStories(creator: Address, viewer: string | undefined): Promise<StoryDto[]> {
  const rows = await query<StoryRow>(
    "select * from stories where creator = $1 and expires_at > now() order by created_at asc",
    [creator],
  );
  if (rows.length === 0) return [];

  const standing = await standingOf(creator, viewer);
  const seenRows = viewer
    ? await query<{ story_id: string }>(
        `select story_id from story_views where viewer = $1 and story_id in (${rows
          .map((_, i) => `$${i + 2}`)
          .join(", ")})`,
        [viewer, ...rows.map((row) => row.id)],
      )
    : [];
  const seen = new Set(seenRows.map((row) => row.story_id));

  return Promise.all(
    rows.map(async (row): Promise<StoryDto> => {
      const unlocked = await canOpen(row, viewer, standing);
      return {
        id: row.id,
        creator: row.creator,
        kind: row.kind,
        access: row.access,
        minSupport: BigInt(row.min_support).toString(),
        post: row.post,
        createdAt: iso(row.created_at),
        expiresAt: iso(row.expires_at),
        unlocked,
        preview: row.preview,
        mediaUrl:
          unlocked && row.media_key ? await signedUrl(row.media_key, MEDIA_LINK_TTL_SECS) : null,
        body: unlocked ? row.body : null,
        // The layers are part of the story, not of its preview: they travel with the media
        // link or not at all.
        overlay: unlocked ? readOverlay(row.overlay) : null,
        background: row.background,
        seen: seen.has(row.id),
      };
    }),
  );
}

/** Creators with active stories: the viewer's own first, then followed creators, then the rest. */
export async function storyTray(viewer: string | undefined): Promise<StoryTrayItem[]> {
  const rows = await query<{ creator: string; id: string; access: StoryAccess }>(
    `select creator, id, access from stories
     where expires_at > now() and creator not in (select wallet from closed_accounts)
     order by created_at desc`,
  );
  if (rows.length === 0) return [];

  const seenRows = viewer
    ? await query<{ story_id: string }>("select story_id from story_views where viewer = $1", [
        viewer,
      ])
    : [];
  const seen = new Set(seenRows.map((row) => row.story_id));
  const following = new Set(viewer ? await listFollowing(viewer) : []);
  const blocked = await blockedBy(viewer);

  const byCreator = new Map<string, { count: number; hasUnseen: boolean; hasLocked: boolean }>();
  for (const row of rows) {
    if (blocked.has(row.creator)) continue;
    const entry = byCreator.get(row.creator) ?? { count: 0, hasUnseen: false, hasLocked: false };
    entry.count += 1;
    entry.hasUnseen ||= !seen.has(row.id);
    entry.hasLocked ||= row.access === "supporters" || row.access === "post_donors";
    byCreator.set(row.creator, entry);
  }

  const authors = await loadAuthors([...byCreator.keys()]);
  const rank = (creator: string) => (creator === viewer ? 0 : following.has(creator) ? 1 : 2);
  return [...byCreator.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]) || Number(b[1].hasUnseen) - Number(a[1].hasUnseen))
    .map(([creator, entry]) => ({ author: authors.get(creator)!, ...entry }));
}

export async function markStorySeen(viewer: Address, storyId: string): Promise<void> {
  const story = await queryOne("select id from stories where id = $1", [storyId]);
  if (!story) return;
  await query(
    "insert into story_views (story_id, viewer) values ($1, $2) on conflict do nothing",
    [storyId, viewer],
  );
}
