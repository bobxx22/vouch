/**
 * Writes the off-chain schema to `db/schema.sql`, for pasting into the Supabase SQL editor.
 *
 *   pnpm script db-schema
 *
 * The app applies the same statements on start, so this file is only needed when the database
 * should exist before the first request, or for review.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { MIGRATIONS, SCHEMA_SQL } from "../src/lib/server/schema";

const target = path.join(process.cwd(), "..", "db", "schema.sql");
mkdirSync(path.dirname(target), { recursive: true });
writeFileSync(
  target,
  `-- Vouch: off-chain schema (Postgres / Supabase).
-- Generated from app/src/lib/server/schema.ts by \`pnpm script db-schema\`. Do not edit by hand.
--
-- Money, post state and supporter totals are not here: they live on-chain.
-- Row level security is enabled on every table with no policies, so the public API keys of a
-- Supabase project cannot read or write anything; the app talks to the database from its
-- server only, after checking the wallet session.
${SCHEMA_SQL.trimEnd()}

-- Migrations, in order (the app records each in schema_migrations when it applies it).
${MIGRATIONS.map(
  (migration) =>
    `-- ${migration.id}${migration.backfill ? " (the app also fills the new columns for existing rows)" : ""}
${migration.sql}
insert into schema_migrations (id) values ('${migration.id}') on conflict (id) do nothing;`,
).join(`

`)}
`,
);
console.log(`Wrote ${path.relative(process.cwd(), target)}`);
