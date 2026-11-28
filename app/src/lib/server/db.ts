import "server-only";

import path from "node:path";

import { DATABASE_URL, LOCAL_DATA_DIR } from "./env";
import { MIGRATIONS, SCHEMA_SQL } from "./schema";

/**
 * One tiny database interface with two drivers:
 * - Supabase Postgres (through its connection pooler) when DATABASE_URL is set;
 * - an embedded Postgres (PGlite, WASM) stored on disk for local development.
 *
 * Both speak the same SQL, so there is a single set of queries and no ORM.
 */

export type Row = Record<string, unknown>;

export interface Database {
  query<T extends Row = Row>(text: string, params?: unknown[]): Promise<T[]>;
  /** Which driver is active, for diagnostics. */
  readonly driver: "postgres" | "pglite";
}

async function connectPostgres(url: string): Promise<Database> {
  const { default: postgres } = await import("postgres");
  // Supabase's transaction pooler does not support prepared statements. Every serverless
  // instance holds its own pool and the pooler counts clients across all of them (200 on the
  // free plan), so each instance keeps two connections at most and lets idle ones go quickly.
  const sql = postgres(url, {
    prepare: false,
    max: 2,
    idle_timeout: 5,
    max_lifetime: 60 * 5,
    connect_timeout: 10,
    onnotice: () => {},
  });
  return {
    driver: "postgres",
    async query<T extends Row>(text: string, params: unknown[] = []) {
      const rows = await sql.unsafe(text, params as never[]);
      return rows as unknown as T[];
    },
  };
}

async function connectPglite(): Promise<Database> {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite(path.join(LOCAL_DATA_DIR, "pglite"));
  await db.waitReady;
  return {
    driver: "pglite",
    async query<T extends Row>(text: string, params: unknown[] = []) {
      // Statements without parameters may contain several commands (the schema does).
      if (params.length === 0) {
        const results = await db.exec(text);
        return (results.at(-1)?.rows ?? []) as T[];
      }
      const result = await db.query<T>(text, params);
      return result.rows;
    },
  };
}

async function connect(): Promise<Database> {
  const database = DATABASE_URL ? await connectPostgres(DATABASE_URL) : await connectPglite();
  await database.query(SCHEMA_SQL);
  await migrate(database);
  return database;
}

/** Runs the migrations this database has not seen yet, oldest first. */
async function migrate(database: Database): Promise<void> {
  const done = new Set(
    (await database.query<{ id: string }>("select id from schema_migrations", [])).map(
      (row) => row.id,
    ),
  );
  for (const migration of MIGRATIONS) {
    if (done.has(migration.id)) continue;
    await database.query(migration.sql);
    await migration.backfill?.((text, params = []) => database.query(text, params));
    await database.query(
      "insert into schema_migrations (id) values ($1) on conflict (id) do nothing",
      [migration.id],
    );
  }
}

// Survives hot reloads in development: one connection per server process.
const globalForDb = globalThis as unknown as { __vouchDb?: Promise<Database> };

export function getDb(): Promise<Database> {
  globalForDb.__vouchDb ??= connect().catch((error) => {
    globalForDb.__vouchDb = undefined;
    throw error;
  });
  return globalForDb.__vouchDb;
}

/** Runs one parameterized query. Placeholders are `$1`, `$2`, … */
export async function query<T extends Row = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  const db = await getDb();
  return db.query<T>(text, params);
}

export async function queryOne<T extends Row = Row>(
  text: string,
  params: unknown[] = [],
): Promise<T | undefined> {
  const rows = await query<T>(text, params);
  return rows[0];
}
