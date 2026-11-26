import "server-only";

import {
  type Address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createNoopSigner,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  type Instruction,
  isAddress,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  type TransactionSigner,
} from "@solana/kit";

import { unstable_rethrow } from "next/navigation";

import { usdcAta } from "@/lib/solana/pdas";

import { rpc } from "./chain";
import { APP_URL } from "./env";

/**
 * Solana Actions ("Blinks").
 *
 * An Action is a small HTTP API: `GET` describes what can be done (title, picture, buttons),
 * `POST` receives the wallet address of whoever pressed a button and answers with an unsigned
 * transaction for that wallet to sign. Any client that understands the spec (X with a wallet
 * extension, wallets, dial.to) can therefore send money to a post or a creator without ever
 * loading this app. The transaction is built by the same instruction builders the app uses.
 */

/** Genesis hash prefix that identifies devnet in the Actions spec (CAIP-2). */
const DEVNET_CHAIN_ID = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
const ACTION_VERSION = "2.4";

/** Blink clients call from other origins, so every Action response is CORS-open. */
export const ACTION_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": ACTION_VERSION,
  "X-Blockchain-Ids": DEVNET_CHAIN_ID,
  "Content-Type": "application/json",
};

export type ActionParameter = {
  name: string;
  label: string;
  required?: boolean;
  type?: "text" | "number" | "select" | "radio";
  min?: number;
  options?: { label: string; value: string; selected?: boolean }[];
};

export type LinkedAction = {
  type: "transaction";
  label: string;
  href: string;
  parameters?: ActionParameter[];
};

export type ActionDescription = {
  type: "action";
  icon: string;
  title: string;
  description: string;
  label: string;
  disabled?: boolean;
  links?: { actions: LinkedAction[] };
  error?: { message: string };
};

export function actionJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: ACTION_HEADERS });
}

/** The spec's error shape: clients show `message` to the person as is. */
export function actionError(message: string, status = 400): Response {
  return actionJson({ message }, status);
}

export function actionOptions(): Response {
  return new Response(null, { status: 204, headers: ACTION_HEADERS });
}

/** Thrown inside handlers to answer with a readable Action error. */
export class ActionFailure extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

/** Wraps an Action handler: known failures become spec errors, anything else a generic one. */
export function actionRoute<Args extends unknown[]>(
  handler: (...args: Args) => Promise<Response>,
): (...args: Args) => Promise<Response> {
  return async (...args: Args) => {
    try {
      return await handler(...args);
    } catch (error) {
      unstable_rethrow(error);
      if (error instanceof ActionFailure) return actionError(error.message, error.status);
      console.error(error);
      return actionError("Something went wrong on our side. Try again.", 500);
    }
  };
}

/**
 * Origin to use in links inside Action responses. Behind a proxy (Vercel) the forwarded host
 * is the public one; in development it is whatever the request came in on.
 */
export function publicOrigin(request: Request): string {
  const forwardedHost = request.headers.get("x-forwarded-host");
  if (forwardedHost) {
    const protocol = request.headers.get("x-forwarded-proto") ?? "https";
    return `${protocol}://${forwardedHost}`;
  }
  try {
    return new URL(request.url).origin;
  } catch {
    return APP_URL;
  }
}

/** Reads `{ account }` from an Action POST body. */
export async function readActionAccount(request: Request): Promise<Address> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ActionFailure("Expected a JSON body with the wallet address.");
  }
  const account = (body as { account?: unknown } | null)?.account;
  if (typeof account !== "string" || !isAddress(account)) {
    throw new ActionFailure("That wallet address is not valid.");
  }
  return account;
}

/** Parses a dollar amount from a query parameter into base units (6 decimals). */
export function parseActionAmount(value: string | null): bigint {
  const clean = (value ?? "").trim().replace(/^\$/, "");
  if (!/^\d{1,9}(\.\d{1,6})?$/.test(clean)) throw new ActionFailure("Enter an amount in dollars.");
  const [whole = "0", fraction = ""] = clean.split(".");
  const amount = BigInt(whole) * 1_000_000n + BigInt((fraction + "000000").slice(0, 6));
  if (amount <= 0n) throw new ActionFailure("Enter an amount above zero.");
  return amount;
}

/** USDC balance of a wallet, zero when it has no token account yet. */
export async function usdcBalanceOf(owner: Address): Promise<bigint> {
  try {
    const balance = await rpc
      .getTokenAccountBalance(await usdcAta(owner), { commitment: "confirmed" })
      .send();
    return BigInt(balance.value.amount);
  } catch {
    return 0n;
  }
}

/**
 * Builds the unsigned transaction a Blink client hands to the wallet.
 * `build` receives a signer that stands in for the wallet: it marks the account as a signer
 * and fee payer without holding any key.
 */
export async function buildActionTransaction(
  account: Address,
  build: (signer: TransactionSigner) => Promise<Instruction[]>,
): Promise<string> {
  const signer = createNoopSigner(account);
  const [instructions, { value: latestBlockhash }] = await Promise.all([
    build(signer),
    rpc.getLatestBlockhash({ commitment: "confirmed" }).send(),
  ]);
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (tx) => setTransactionMessageFeePayerSigner(signer, tx),
    (tx) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, tx),
    (tx) => appendTransactionMessageInstructions(instructions, tx),
  );
  return getBase64EncodedWireTransaction(compileTransaction(message));
}

/** What the Blink shows after the transaction lands. */
export function completedAction(icon: string, title: string, description: string) {
  return {
    type: "inline" as const,
    action: { type: "completed" as const, icon, title, description, label: "Done" },
  };
}

export function formatActionUsd(base: bigint | string): string {
  const value = BigInt(base);
  const whole = value / 1_000_000n;
  const cents = (value % 1_000_000n) / 10_000n;
  const grouped = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return cents === 0n ? `$${grouped}` : `$${grouped}.${cents.toString().padStart(2, "0")}`;
}
