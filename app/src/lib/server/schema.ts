/**
 * Off-chain schema. Plain Postgres, so the same statements run on the embedded development
 * database and on Supabase. Every statement is idempotent: the app applies the schema on start.
 *
 * Money, post state and supporter totals are NOT here: they live on-chain. This database only
 * holds what the chain should not carry (text, media references, social graph).
 * A copy for manual use is kept in `db/schema.sql` (`pnpm script db-schema` refreshes it).
 */
export const SCHEMA_SQL = /* sql */ `
create table if not exists profiles (
  wallet        text primary key,
  username      text unique,
  display_name  text,
  bio           text,
  avatar_key    text,
  links         jsonb not null default '[]'::jsonb,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- Post content, addressed by the SHA-256 that the creator commits to on-chain.
create table if not exists post_content (
  content_hash  text primary key,
  creator       text not null,
  content       jsonb not null,
  created_at    timestamptz not null default now()
);
create index if not exists post_content_creator_idx on post_content (creator);

create table if not exists follows (
  follower    text not null,
  followee    text not null,
  created_at  timestamptz not null default now(),
  primary key (follower, followee)
);
create index if not exists follows_followee_idx on follows (followee);

create table if not exists likes (
  wallet      text not null,
  post        text not null,
  created_at  timestamptz not null default now(),
  primary key (wallet, post)
);
create index if not exists likes_post_idx on likes (post);

create table if not exists comments (
  id          bigserial primary key,
  post        text not null,
  wallet      text not null,
  body        text not null,
  created_at  timestamptz not null default now()
);
create index if not exists comments_post_idx on comments (post, created_at);

-- Uploaded files. "private" files are only served through signed, expiring links.
create table if not exists media (
  key           text primary key,
  owner         text not null,
  content_type  text not null,
  size_bytes    bigint not null default 0,
  visibility    text not null check (visibility in ('public', 'private')),
  created_at    timestamptz not null default now()
);

create table if not exists stories (
  id           text primary key,
  creator      text not null,
  kind         text not null check (kind in ('image', 'video', 'text')),
  media_key    text,
  -- Tiny blurred preview shown to viewers who cannot open the story yet.
  preview      text,
  body         text,
  background   text,
  access       text not null check (access in ('public', 'followers', 'supporters', 'post_donors')),
  -- "supporters": minimum lifetime support of the creator, in token base units.
  min_support  bigint not null default 0,
  -- "post_donors": the post the viewer must have contributed to.
  post         text,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null
);
create index if not exists stories_creator_idx on stories (creator, expires_at);

create table if not exists story_views (
  story_id   text not null,
  viewer     text not null,
  viewed_at  timestamptz not null default now(),
  primary key (story_id, viewer)
);

-- Proof files of promises. The SHA-256 is what the creator writes on-chain.
create table if not exists proofs (
  post        text primary key,
  creator     text not null,
  media_key   text,
  note        text,
  sha256      text not null,
  created_at  timestamptz not null default now()
);

-- Explanations of disputes; the hash is emitted on-chain with the dispute.
create table if not exists dispute_notes (
  post         text not null,
  supporter    text not null,
  reason       text not null,
  reason_hash  text not null,
  created_at   timestamptz not null default now(),
  primary key (post, supporter)
);

-- Grants of the sponsored devnet faucet, so that its limits hold across server instances.
-- "client" is a keyed hash of the caller's network address, never the address itself.
create table if not exists faucet_grants (
  id          bigserial primary key,
  client      text not null,
  wallet      text not null,
  lamports    bigint not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists faucet_grants_created_idx on faucet_grants (created_at);

-- Sign-in nonces that were already exchanged for a session. A nonce is accepted once.
create table if not exists signin_nonces (
  nonce    text primary key,
  used_at  timestamptz not null default now()
);

-- Which of the numbered migrations below have run (see MIGRATIONS).
create table if not exists schema_migrations (
  id          text primary key,
  applied_at  timestamptz not null default now()
);

-- Row level security: the app talks to the database only from the server with a privileged
-- connection, so no policies are defined and direct access with public API keys is denied.
do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'post_content', 'follows', 'likes', 'comments', 'media',
    'stories', 'story_views', 'proofs', 'dispute_notes', 'faucet_grants', 'signin_nonces',
    'schema_migrations'
  ] loop
    -- Only when it is not on yet: the statement takes an exclusive lock, and several server
    -- instances starting at once would otherwise deadlock on it.
    if not (select relrowsecurity from pg_class where oid = t::regclass) then
      execute format('alter table %I enable row level security', t);
    end if;
  end loop;
end $$;
`;

import { normalizeSearch } from "@/lib/shared/search";

type Query = (text: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;

export type Migration = {
  id: string;
  sql: string;
  /** Fills new columns for rows that existed before; must be safe to run again. */
  backfill?: (query: Query) => Promise<void>;
};

/** What a profile is found by: its @username and its display name, folded. */
export function profileSearchText(username: string | null, displayName: string | null): string {
  return normalizeSearch(`${username ?? ""} ${displayName ?? ""}`);
}

/**
 * Changes to tables that already exist, in order. Each runs once per database (recorded in
 * `schema_migrations`) and is written so that running it twice would be harmless as well,
 * because two server instances can start at the same moment. New tables still go into
 * `SCHEMA_SQL` above; a migration is for what `create table if not exists` cannot change.
 */
export const MIGRATIONS: readonly Migration[] = [
  {
    // Stickers and the framing of a video: the layers the story editor stores next to the
    // media (see lib/shared/story-overlay.ts). Gated exactly like the media itself.
    id: "2026-11-28-story-overlay",
    sql: "alter table stories add column if not exists overlay jsonb;",
  },
  {
    // Search: a case-folded copy of what is searched (see lib/shared/search.ts), so that LIKE
    // finds "Собака" from "собака" whatever the database's locale.
    id: "2026-11-28-search-text",
    sql: `alter table post_content add column if not exists search_text text;
alter table profiles add column if not exists search_text text;`,
    async backfill(query) {
      const contents = await query(
        "select content_hash, content from post_content where search_text is null",
        [],
      );
      for (const row of contents) {
        const content = (typeof row.content === "string" ? JSON.parse(row.content) : row.content) as {
          description?: unknown;
        } | null;
        await query("update post_content set search_text = $1 where content_hash = $2", [
          normalizeSearch(String(content?.description ?? "")),
          row.content_hash,
        ]);
      }
      const profiles = await query(
        "select wallet, username, display_name from profiles where search_text is null",
        [],
      );
      for (const row of profiles) {
        await query("update profiles set search_text = $1 where wallet = $2", [
          profileSearchText(row.username as string | null, row.display_name as string | null),
          row.wallet,
        ]);
      }
    },
  },
  {
    // Streamer mode: pseudonyms for the address bar (see lib/server/streamer.ts). A token opens
    // its page only with the browser's secret, of which only the hash is kept here.
    id: "2026-11-28-streamer-links",
    sql: `create table if not exists streamer_links (
  token        text primary key,
  secret_hash  text not null,
  target       text not null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null
);
create index if not exists streamer_links_secret_idx on streamer_links (secret_hash, target);
alter table streamer_links enable row level security;`,
  },
  {
    // "Close my account" (see lib/server/accounts.ts): the off-chain data is deleted and the
    // wallet is listed here, which keeps its profile out of the feed and search. On-chain
    // records cannot be closed by anyone; reopening deletes the row.
    id: "2026-11-28-closed-accounts",
    sql: `create table if not exists closed_accounts (
  wallet     text primary key,
  closed_at  timestamptz not null default now()
);
alter table closed_accounts enable row level security;`,
  },
  {
    // Blocking (see lib/server/blocks.ts): who blocked whom. Off-chain only.
    id: "2026-11-28-blocks",
    sql: `create table if not exists blocks (
  blocker     text not null,
  blocked     text not null,
  created_at  timestamptz not null default now(),
  primary key (blocker, blocked)
);
create index if not exists blocks_blocked_idx on blocks (blocked);
alter table blocks enable row level security;`,
  },
  {
    // Notifications (see lib/server/notifications.ts) and the kinds each wallet switched off.
    // `dedupe` names the event, so the same event never reaches anyone twice.
    id: "2026-11-28-notifications",
    sql: `create table if not exists notifications (
  id          bigserial primary key,
  recipient   text not null,
  kind        text not null,
  actor       text,
  post        text,
  amount      bigint,
  detail      jsonb not null default '{}'::jsonb,
  dedupe      text not null,
  created_at  timestamptz not null default now(),
  read_at     timestamptz,
  unique (recipient, dedupe)
);
create index if not exists notifications_recipient_idx on notifications (recipient, id desc);
create index if not exists notifications_dedupe_idx on notifications (dedupe);
create table if not exists notification_settings (
  wallet      text primary key,
  muted       jsonb not null default '[]'::jsonb,
  updated_at  timestamptz not null default now()
);
alter table notifications enable row level security;
alter table notification_settings enable row level security;`,
  },
  {
    // The "…" menu of a post (see lib/server/curation.ts): saved posts, hidden posts, muted
    // creators, and reports for the moderator. One report per reporter and post.
    id: "2026-11-28-curation",
    sql: `create table if not exists saved_posts (
  wallet      text not null,
  post        text not null,
  created_at  timestamptz not null default now(),
  primary key (wallet, post)
);
create table if not exists hidden_posts (
  wallet      text not null,
  post        text not null,
  created_at  timestamptz not null default now(),
  primary key (wallet, post)
);
create table if not exists muted_creators (
  wallet      text not null,
  creator     text not null,
  created_at  timestamptz not null default now(),
  primary key (wallet, creator)
);
create table if not exists reports (
  id          bigserial primary key,
  reporter    text not null,
  post        text not null,
  creator     text not null,
  reason      text not null,
  note        text,
  created_at  timestamptz not null default now(),
  unique (reporter, post)
);
alter table saved_posts enable row level security;
alter table hidden_posts enable row level security;
alter table muted_creators enable row level security;
alter table reports enable row level security;`,
  },
  {
    // The Postgres driver serialises a parameter cast to jsonb itself, so a JSON string passed
    // as `$n::jsonb` was stored as a JSON *string* rather than the value it encodes (the
    // embedded database did not do that). Parameters are now cast as `$n::text::jsonb`; this
    // unwraps the rows written before.
    id: "2026-11-28-unwrap-json-strings",
    sql: `update post_content set content = (content #>> '{}')::jsonb where jsonb_typeof(content) = 'string';
update profiles set links = (links #>> '{}')::jsonb where jsonb_typeof(links) = 'string';
update stories set overlay = (overlay #>> '{}')::jsonb where jsonb_typeof(overlay) = 'string';
update notifications set detail = (detail #>> '{}')::jsonb where jsonb_typeof(detail) = 'string';
update notification_settings set muted = (muted #>> '{}')::jsonb where jsonb_typeof(muted) = 'string';`,
  },
];
