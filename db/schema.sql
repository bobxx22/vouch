-- Vouch: off-chain schema (Postgres / Supabase).
-- Generated from app/src/lib/server/schema.ts by `pnpm script db-schema`. Do not edit by hand.
--
-- Money, post state and supporter totals are not here: they live on-chain.
-- Row level security is enabled on every table with no policies, so the public API keys of a
-- Supabase project cannot read or write anything; the app talks to the database from its
-- server only, after checking the wallet session.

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
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- Migrations, in order (the app records each in schema_migrations when it applies it).
-- 2026-11-28-story-overlay
alter table stories add column if not exists overlay jsonb;
insert into schema_migrations (id) values ('2026-11-28-story-overlay') on conflict (id) do nothing;

-- 2026-11-28-search-text (the app also fills the new columns for existing rows)
alter table post_content add column if not exists search_text text;
alter table profiles add column if not exists search_text text;
insert into schema_migrations (id) values ('2026-11-28-search-text') on conflict (id) do nothing;

-- 2026-11-28-streamer-links
create table if not exists streamer_links (
  token        text primary key,
  secret_hash  text not null,
  target       text not null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null
);
create index if not exists streamer_links_secret_idx on streamer_links (secret_hash, target);
alter table streamer_links enable row level security;
insert into schema_migrations (id) values ('2026-11-28-streamer-links') on conflict (id) do nothing;

-- 2026-11-28-closed-accounts
create table if not exists closed_accounts (
  wallet     text primary key,
  closed_at  timestamptz not null default now()
);
alter table closed_accounts enable row level security;
insert into schema_migrations (id) values ('2026-11-28-closed-accounts') on conflict (id) do nothing;

-- 2026-11-28-blocks
create table if not exists blocks (
  blocker     text not null,
  blocked     text not null,
  created_at  timestamptz not null default now(),
  primary key (blocker, blocked)
);
create index if not exists blocks_blocked_idx on blocks (blocked);
alter table blocks enable row level security;
insert into schema_migrations (id) values ('2026-11-28-blocks') on conflict (id) do nothing;

-- 2026-11-28-notifications
create table if not exists notifications (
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
alter table notification_settings enable row level security;
insert into schema_migrations (id) values ('2026-11-28-notifications') on conflict (id) do nothing;

-- 2026-11-28-curation
create table if not exists saved_posts (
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
alter table reports enable row level security;
insert into schema_migrations (id) values ('2026-11-28-curation') on conflict (id) do nothing;
