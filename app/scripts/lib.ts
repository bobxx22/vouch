/**
 * Shared helpers for the command-line scripts (devnet setup, smoke test, seeding).
 * Run them from `app/` with `pnpm script <name>`; they read `../.env.local`.
 */
import os from "node:os";
import path from "node:path";

import {
  createClient,
  createKeyPairSignerFromPrivateKeyBytes,
  type KeyPairSigner,
} from "@solana/kit";
import { solanaRpc } from "@solana/kit-plugin-rpc";
import { signerFromFile } from "@solana/kit-plugin-signer";

export const RPC_URL = process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com";

export function expandHome(file: string): string {
  return file.startsWith("~") ? path.join(os.homedir(), file.slice(1)) : file;
}

export function deployerKeypairPath(): string {
  return expandHome(process.env.DEPLOYER_KEYPAIR_PATH ?? "~/.config/solana/id.json");
}

/** Kit client whose payer and identity are the deployer keypair. */
export async function createDeployerClient() {
  return await createClient()
    .use(signerFromFile(deployerKeypairPath()))
    // v0 messages, like the web app: every wallet and explorer reads them.
    .use(solanaRpc({ rpcUrl: RPC_URL, transactionConfig: { version: 0 } }));
}

export type DeployerClient = Awaited<ReturnType<typeof createDeployerClient>>;

export function usdc(amount: number): bigint {
  return BigInt(Math.round(amount * 1_000_000));
}

export function formatUsdc(baseUnits: bigint): string {
  return (Number(baseUnits) / 1_000_000).toFixed(2);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * The demo wallet's three accounts, when NEXT_PUBLIC_DEMO_WALLET_SEED is set in `.env.local`
 * (development only). Lets the scripts prepare exactly the accounts the browser will open.
 */
export async function demoSigners(): Promise<KeyPairSigner[]> {
  const seed = process.env.NEXT_PUBLIC_DEMO_WALLET_SEED;
  if (!seed) return [];
  const { deriveDemoSeed } = await import("../src/lib/client/demo-wallet");
  return Promise.all(
    [0, 1, 2].map(async (index) =>
      createKeyPairSignerFromPrivateKeyBytes(await deriveDemoSeed(seed, index)),
    ),
  );
}
