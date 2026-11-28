import "server-only";

import type { Address } from "@solana/kit";

import type { DeletionSummary, UserDataExport } from "@/lib/shared/user-data";
import { explorerAddressUrl } from "@/lib/solana/deployment";

import { getProfile } from "./chain";
import { query, queryOne } from "./db";
import { APP_URL } from "./env";
import { absolutePublicUrl, deleteFiles, signedUrl, type Visibility } from "./storage";

/**
 * "Download my data" and "Delete my data".
 *
 * Both work on exactly one wallet: the caller passes the wallet of the verified session, and
 * every statement below filters by it. There is no way to name another wallet.
 *
 * What can be deleted is what lives in this database and in file storage. Posts,
 * contributions, tips, the username and the reputation counters are Solana accounts: the
 * program has no instruction that erases them, and the server could not sign one anyway.
 */

const PRIVATE_LINK_TTL_SECS = 60 * 60;

type Timestamp = string | Date;

function iso(value: Timestamp): string {
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

/** The on-chain username of a wallet, if it claimed one. */
export async function usernameOf(wallet: Address): Promise<string | null> {
  return (await getProfile(wallet))?.username ?? null;
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

/** Every row the database holds under this wallet. */
export async function exportUserData(wallet: Address): Promise<UserDataExport> {
  const [
    profile,
    following,
    followers,
    likes,
    comments,
    stories,
    storyViews,
    media,
    posts,
    proofs,
    disputeNotes,
    faucetGrants,
    blocks,
    notifications,
    notificationSettings,
    curation,
  ] = await Promise.all([
    queryOne<{
      username: string | null;
      display_name: string | null;
      bio: string | null;
      avatar_key: string | null;
      links: unknown;
      created_at: Timestamp;
      updated_at: Timestamp;
    }>(
      "select username, display_name, bio, avatar_key, links, created_at, updated_at from profiles where wallet = $1",
      [wallet],
    ),
    query<{ followee: string; created_at: Timestamp }>(
      "select followee, created_at from follows where follower = $1 order by created_at",
      [wallet],
    ),
    query<{ follower: string; created_at: Timestamp }>(
      "select follower, created_at from follows where followee = $1 order by created_at",
      [wallet],
    ),
    query<{ post: string; created_at: Timestamp }>(
      "select post, created_at from likes where wallet = $1 order by created_at",
      [wallet],
    ),
    query<{ id: string | number; post: string; body: string; created_at: Timestamp }>(
      "select id, post, body, created_at from comments where wallet = $1 order by created_at",
      [wallet],
    ),
    query<{
      id: string;
      kind: string;
      access: string;
      min_support: string | number | bigint;
      post: string | null;
      body: string | null;
      background: string | null;
      media_key: string | null;
      preview: string | null;
      overlay: unknown;
      created_at: Timestamp;
      expires_at: Timestamp;
    }>(
      `select id, kind, access, min_support, post, body, background, media_key, preview, overlay, created_at, expires_at
       from stories where creator = $1 order by created_at`,
      [wallet],
    ),
    query<{ story_id: string; viewed_at: Timestamp }>(
      "select story_id, viewed_at from story_views where viewer = $1 order by viewed_at",
      [wallet],
    ),
    query<{
      key: string;
      content_type: string;
      size_bytes: string | number | bigint;
      visibility: Visibility;
      created_at: Timestamp;
    }>(
      "select key, content_type, size_bytes, visibility, created_at from media where owner = $1 order by created_at",
      [wallet],
    ),
    query<{ content_hash: string; content: unknown; created_at: Timestamp }>(
      "select content_hash, content, created_at from post_content where creator = $1 order by created_at",
      [wallet],
    ),
    query<{
      post: string;
      note: string | null;
      media_key: string | null;
      sha256: string;
      created_at: Timestamp;
    }>(
      "select post, note, media_key, sha256, created_at from proofs where creator = $1 order by created_at",
      [wallet],
    ),
    query<{ post: string; reason: string; reason_hash: string; created_at: Timestamp }>(
      "select post, reason, reason_hash, created_at from dispute_notes where supporter = $1 order by created_at",
      [wallet],
    ),
    query<{ client: string; lamports: string | number | bigint; created_at: Timestamp }>(
      "select client, lamports, created_at from faucet_grants where wallet = $1 order by created_at",
      [wallet],
    ),
    query<{ blocked: string; created_at: Timestamp }>(
      "select blocked, created_at from blocks where blocker = $1 order by created_at",
      [wallet],
    ),
    query<{
      kind: string;
      actor: string | null;
      post: string | null;
      amount: string | number | bigint | null;
      detail: unknown;
      created_at: Timestamp;
      read_at: Timestamp | null;
    }>(
      "select kind, actor, post, amount, detail, created_at, read_at from notifications where recipient = $1 order by id",
      [wallet],
    ),
    query<{ muted: unknown }>("select muted from notification_settings where wallet = $1", [wallet]),
    Promise.all([
      query<{ post: string; created_at: Timestamp }>(
        "select post, created_at from saved_posts where wallet = $1 order by created_at",
        [wallet],
      ),
      query<{ post: string; created_at: Timestamp }>(
        "select post, created_at from hidden_posts where wallet = $1 order by created_at",
        [wallet],
      ),
      query<{ creator: string; created_at: Timestamp }>(
        "select creator, created_at from muted_creators where wallet = $1 order by created_at",
        [wallet],
      ),
      query<{ post: string; reason: string; note: string | null; created_at: Timestamp }>(
        "select post, reason, note, created_at from reports where reporter = $1 order by id",
        [wallet],
      ),
    ]),
  ]);

  const linkExpiry = new Date(Date.now() + PRIVATE_LINK_TTL_SECS * 1000).toISOString();
  const files = await Promise.all(
    media.map(async (row): Promise<UserDataExport["files"][number]> => {
      const file = {
        key: row.key,
        contentType: row.content_type,
        sizeBytes: Number(row.size_bytes),
        visibility: row.visibility,
        uploadedAt: iso(row.created_at),
      };
      if (row.visibility === "public") {
        return { ...file, url: absolutePublicUrl(row.key), urlExpiresAt: null };
      }
      try {
        const link = await signedUrl(row.key, PRIVATE_LINK_TTL_SECS);
        return {
          ...file,
          url: link.startsWith("http") ? link : `${APP_URL}${link}`,
          urlExpiresAt: linkExpiry,
        };
      } catch {
        // An upload that was announced but never finished has a row and no file.
        return { ...file, url: null, urlExpiresAt: null };
      }
    }),
  );

  return {
    format: "vouch-user-data",
    version: 1,
    exportedAt: new Date().toISOString(),
    wallet,
    about: [
      "Everything the Vouch database and file storage hold under this wallet.",
      "Links to private files (story media) expire one hour after the export.",
      "networkKey in faucetGrants is a keyed hash of the network address a grant was requested from, kept for abuse limits; the address itself is never stored.",
    ],
    onChain: {
      note: "Your username, posts, contributions, tips and reputation counters are Solana accounts, not database rows. They are public, they are not part of this file, and nobody can delete them.",
      explorer: explorerAddressUrl(wallet),
    },
    profile: profile
      ? {
          username: profile.username,
          displayName: profile.display_name,
          bio: profile.bio,
          avatarKey: profile.avatar_key,
          links: Array.isArray(profile.links)
            ? profile.links.filter((link): link is string => typeof link === "string")
            : [],
          createdAt: iso(profile.created_at),
          updatedAt: iso(profile.updated_at),
        }
      : null,
    following: following.map((row) => ({ wallet: row.followee, since: iso(row.created_at) })),
    followers: followers.map((row) => ({ wallet: row.follower, since: iso(row.created_at) })),
    likes: likes.map((row) => ({ post: row.post, at: iso(row.created_at) })),
    comments: comments.map((row) => ({
      id: String(row.id),
      post: row.post,
      body: row.body,
      at: iso(row.created_at),
    })),
    stories: stories.map((row) => ({
      id: row.id,
      kind: row.kind,
      access: row.access,
      minSupport: BigInt(row.min_support).toString(),
      post: row.post,
      body: row.body,
      background: row.background,
      mediaKey: row.media_key,
      preview: row.preview,
      overlay: typeof row.overlay === "string" ? JSON.parse(row.overlay) : (row.overlay ?? null),
      createdAt: iso(row.created_at),
      expiresAt: iso(row.expires_at),
    })),
    storyViews: storyViews.map((row) => ({ story: row.story_id, at: iso(row.viewed_at) })),
    blocks: blocks.map((row) => ({ wallet: row.blocked, since: iso(row.created_at) })),
    notifications: notifications.map((row) => ({
      kind: row.kind,
      actor: row.actor,
      post: row.post,
      amount: row.amount === null ? null : BigInt(row.amount).toString(),
      detail: typeof row.detail === "string" ? (JSON.parse(row.detail) as unknown) : row.detail,
      at: iso(row.created_at),
      readAt: row.read_at ? iso(row.read_at) : null,
    })),
    savedPosts: curation[0].map((row) => ({ post: row.post, at: iso(row.created_at) })),
    hiddenPosts: curation[1].map((row) => ({ post: row.post, at: iso(row.created_at) })),
    mutedCreators: curation[2].map((row) => ({ wallet: row.creator, at: iso(row.created_at) })),
    reports: curation[3].map((row) => ({
      post: row.post,
      reason: row.reason,
      note: row.note,
      at: iso(row.created_at),
    })),
    mutedNotifications: (() => {
      const muted = notificationSettings[0]?.muted;
      const parsed = typeof muted === "string" ? (JSON.parse(muted) as unknown) : muted;
      return Array.isArray(parsed) ? parsed.filter((kind): kind is string => typeof kind === "string") : [];
    })(),
    files,
    posts: posts.map((row) => ({
      contentHash: row.content_hash,
      content: typeof row.content === "string" ? (JSON.parse(row.content) as unknown) : row.content,
      savedAt: iso(row.created_at),
    })),
    proofs: proofs.map((row) => ({
      post: row.post,
      note: row.note,
      mediaKey: row.media_key,
      sha256: row.sha256,
      savedAt: iso(row.created_at),
    })),
    disputeNotes: disputeNotes.map((row) => ({
      post: row.post,
      reason: row.reason,
      reasonHash: row.reason_hash,
      savedAt: iso(row.created_at),
    })),
    faucetGrants: faucetGrants.map((row) => ({
      lamports: BigInt(row.lamports).toString(),
      networkKey: row.client,
      at: iso(row.created_at),
    })),
  };
}

// ---------------------------------------------------------------------------
// Deletion
// ---------------------------------------------------------------------------

/**
 * Files of a wallet that nothing on-chain depends on: the avatar, story media, uploads that
 * were never used. Pictures of posts and proof files are left alone, because the creator
 * committed to their hashes in a transaction and supporters, or the arbiter of a dispute,
 * may still need to see exactly those files.
 */
const DELETABLE_FILES_SQL = /* sql */ `
  select m.key, m.visibility
  from media m
  where m.owner = $1
    and not exists (
      select 1
      from post_content pc
      cross join lateral jsonb_array_elements(
        case when jsonb_typeof(pc.content -> 'media') = 'array'
             then pc.content -> 'media' else '[]'::jsonb end
      ) as item
      where pc.creator = $1 and item ->> 'key' = m.key
    )
    and not exists (
      select 1 from proofs p where p.creator = $1 and p.media_key = m.key
    )`;

/**
 * One statement, so the rows go together or not at all. `$2` is the JSON list of file keys
 * whose files were already removed from storage.
 */
const DELETE_ROWS_SQL = /* sql */ `
  with
    gone_stories as (
      delete from stories where creator = $1 returning id
    ),
    gone_views as (
      -- What this wallet watched, and who watched this wallet's stories.
      delete from story_views
      where viewer = $1 or story_id in (select id from stories where creator = $1)
      returning 1
    ),
    gone_comments as (delete from comments where wallet = $1 returning 1),
    gone_likes as (delete from likes where wallet = $1 returning 1),
    gone_follows as (delete from follows where follower = $1 returning 1),
    gone_profile as (delete from profiles where wallet = $1 returning 1),
    gone_blocks as (delete from blocks where blocker = $1 returning 1),
    -- Notifications this wallet received, its switches, and the off-chain events it caused
    -- (its comments, follows and stories are gone, so news of them goes too).
    gone_notifications as (
      delete from notifications
      where recipient = $1 or (actor = $1 and kind in ('comment', 'follower', 'story'))
      returning 1
    ),
    gone_notification_settings as (delete from notification_settings where wallet = $1 returning 1),
    gone_saved as (delete from saved_posts where wallet = $1 returning 1),
    gone_hidden as (delete from hidden_posts where wallet = $1 returning 1),
    gone_muted as (delete from muted_creators where wallet = $1 returning 1),
    gone_files as (
      delete from media
      where owner = $1 and key in (select jsonb_array_elements_text($2::text::jsonb))
      returning 1
    )
  select
    (select count(*) from gone_profile)::int as profile,
    (select count(*) from gone_comments)::int as comments,
    (select count(*) from gone_likes)::int as likes,
    (select count(*) from gone_follows)::int as following,
    (select count(*) from gone_stories)::int as stories,
    (select count(*) from gone_views)::int as story_views,
    (select count(*) from gone_files)::int as files,
    (select count(*) from gone_blocks)::int as blocks,
    (select count(*) from gone_notifications)::int as notifications,
    (select count(*) from gone_notification_settings)::int as notification_settings,
    (select count(*) from gone_saved)::int as saved,
    (select count(*) from gone_hidden)::int as hidden,
    (select count(*) from gone_muted)::int as muted`;

/**
 * Deletes the off-chain data of one wallet: profile details and avatar, comments, likes, the
 * list of wallets it follows, stories with their media, and its story views.
 *
 * Kept on purpose: descriptions and pictures of posts, proofs and dispute notes (each is the
 * readable half of a hash the wallet put on-chain, and other people's money may depend on
 * it), the faucet's grant log (its limits would reset otherwise), and other people's choice
 * to follow this wallet.
 *
 * Files go first. If storage fails, nothing has been forgotten and the call can be repeated;
 * the other order could leave files behind that no row points to any more.
 */
export async function deleteUserData(wallet: Address): Promise<DeletionSummary> {
  const files = await query<{ key: string; visibility: Visibility }>(DELETABLE_FILES_SQL, [wallet]);
  await deleteFiles(files);

  const [row] = await query<{
    profile: number;
    comments: number;
    likes: number;
    following: number;
    stories: number;
    story_views: number;
    files: number;
    blocks: number;
  }>(DELETE_ROWS_SQL, [wallet, JSON.stringify(files.map((file) => file.key))]);

  return {
    profile: Number(row?.profile ?? 0) > 0,
    comments: Number(row?.comments ?? 0),
    likes: Number(row?.likes ?? 0),
    following: Number(row?.following ?? 0),
    stories: Number(row?.stories ?? 0),
    storyViews: Number(row?.story_views ?? 0),
    files: Number(row?.files ?? 0),
    blocks: Number(row?.blocks ?? 0),
  };
}
