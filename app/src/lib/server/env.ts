import "server-only";

import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/**
 * Server-side configuration. Nothing here may reach the browser bundle.
 */

/**
 * Folder for the embedded database, uploaded media and the dev session secret.
 * Serverless hosts only allow writes under the temp directory; data kept there is lost
 * whenever the instance is recycled, which is acceptable as a fallback before the cloud
 * database is configured, never as the real setup.
 */
export const LOCAL_DATA_DIR =
  process.env.LOCAL_DATA_DIR ??
  (process.env.VERCEL ? path.join(tmpdir(), "vouch-data") : path.join(process.cwd(), ".data"));

function heliusUrl(): string | undefined {
  const key = process.env.HELIUS_API_KEY;
  return key ? `https://devnet.helius-rpc.com/?api-key=${key}` : undefined;
}

/** RPC used by the server for reads, simulation and sending. May carry an API key. */
export const SERVER_RPC_URL =
  process.env.SOLANA_RPC_URL ?? heliusUrl() ?? "https://api.devnet.solana.com";

/**
 * Postgres connection string (Supabase pooler). Absent in local development. The Supabase
 * integration on Vercel provides the pooled URL as POSTGRES_URL.
 */
export const DATABASE_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL || undefined;

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || undefined;
export const SUPABASE_SERVICE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || undefined;

/** Public origin of the app, used in sign-in messages and Blink metadata. */
export const APP_URL = (
  process.env.NEXT_PUBLIC_APP_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000")
).replace(/\/$/, "");

/**
 * Secret for signing session cookies and private media links.
 * Production must set SESSION_SECRET; development generates one and keeps it on disk so that
 * sessions survive a restart.
 */
let cachedSecret: Uint8Array | undefined;
export function sessionSecret(): Uint8Array {
  if (cachedSecret) return cachedSecret;
  let secret = process.env.SESSION_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production" && process.env.VERCEL) {
      throw new Error("SESSION_SECRET is not set");
    }
    const file = path.join(LOCAL_DATA_DIR, "session-secret");
    if (existsSync(file)) {
      secret = readFileSync(file, "utf8").trim();
    } else {
      secret = randomBytes(32).toString("hex");
      mkdirSync(LOCAL_DATA_DIR, { recursive: true });
      writeFileSync(file, secret, { mode: 0o600 });
    }
  }
  cachedSecret = new TextEncoder().encode(secret);
  return cachedSecret;
}

/** SOL the sponsored faucet may hand out per day in total. */
export const FAUCET_DAILY_SOL = (() => {
  const value = Number(process.env.FAUCET_DAILY_SOL);
  return Number.isFinite(value) && value > 0 ? value : 3;
})();

/**
 * Keypair that sponsors the faucet (fees, a little SOL, and the mint instruction's payer).
 * Either FAUCET_SECRET_KEY (JSON array of 64 bytes) or, locally, a keypair file path.
 */
export function faucetKeypairBytes(): Uint8Array | undefined {
  const inline = process.env.FAUCET_SECRET_KEY;
  if (inline) return Uint8Array.from(JSON.parse(inline) as number[]);
  const file = process.env.FAUCET_KEYPAIR_PATH ?? process.env.DEPLOYER_KEYPAIR_PATH;
  if (file && existsSync(file)) {
    return Uint8Array.from(JSON.parse(readFileSync(file, "utf8")) as number[]);
  }
  return undefined;
}
