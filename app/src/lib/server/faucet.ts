import "server-only";

import {
  type Address,
  createClient,
  createKeyPairSignerFromBytes,
  type Instruction,
  lamports,
} from "@solana/kit";
import { solanaRpc } from "@solana/kit-plugin-rpc";
import { signer } from "@solana/kit-plugin-signer";
import { getTransferSolInstruction } from "@solana-program/system";

import { fetchMaybeFaucetReceipt } from "@/generated/vouch";
import { claimFaucet } from "@/lib/solana/actions";
import { faucetReceiptPda } from "@/lib/solana/pdas";

import { fail } from "./api";
import { getConfig, rpc } from "./chain";
import { faucetKeypairBytes, SERVER_RPC_URL } from "./env";

/**
 * Sponsored faucet: one server-signed transaction gives a new wallet test USDC (through the
 * program's faucet instruction) and, if it is empty, enough SOL for fees and account rent.
 * The recipient signs nothing, so a judge with a brand-new wallet can start in one click.
 *
 * The USDC part is rate-limited on-chain (per-wallet cooldown). The SOL part is limited here.
 */

/** A wallet below this balance gets topped up. */
const SOL_FLOOR = 15_000_000n;
/** Size of a top-up: covers a profile, a couple of posts and several contributions. */
const SOL_TOP_UP = 30_000_000n;
/** The sponsor never spends below this, so one abuser cannot drain it completely. */
const SPONSOR_RESERVE = 50_000_000n;

const WINDOW_MS = 60 * 60 * 1000;
const MAX_TOP_UPS_PER_WINDOW = 40;

async function buildClient() {
  const bytes = faucetKeypairBytes();
  if (!bytes) return undefined;
  const sponsor = await createKeyPairSignerFromBytes(bytes);
  return createClient().use(signer(sponsor)).use(solanaRpc({ rpcUrl: SERVER_RPC_URL }));
}

type SponsorClient = NonNullable<Awaited<ReturnType<typeof buildClient>>>;

const globalForFaucet = globalThis as unknown as {
  __vouchFaucet?: Promise<SponsorClient | undefined>;
  __vouchFaucetTopUps?: number[];
};

function sponsorClient(): Promise<SponsorClient | undefined> {
  globalForFaucet.__vouchFaucet ??= buildClient();
  return globalForFaucet.__vouchFaucet;
}

function topUpAllowed(): boolean {
  const now = Date.now();
  const recent = (globalForFaucet.__vouchFaucetTopUps ?? []).filter((at) => now - at < WINDOW_MS);
  globalForFaucet.__vouchFaucetTopUps = recent;
  return recent.length < MAX_TOP_UPS_PER_WINDOW;
}

export type FaucetResult = {
  signature: string;
  usdc: string;
  sol: string;
};

export async function sponsorFaucet(recipient: Address): Promise<FaucetResult> {
  const client = await sponsorClient();
  if (!client) fail(503, "The sponsored faucet is not configured. Claim with your own wallet instead.");

  const config = await getConfig();
  if (!config || config.faucetAmount === 0n) fail(503, "The faucet is switched off.");

  // Friendly message instead of a failed transaction when the on-chain cooldown is running.
  const receipt = await fetchMaybeFaucetReceipt(rpc, await faucetReceiptPda(recipient));
  if (receipt.exists && receipt.data.totalClaimed > 0n) {
    const nextClaim = Number(receipt.data.lastClaimTs + config.faucetCooldownSecs);
    const wait = nextClaim - Math.floor(Date.now() / 1000);
    if (wait > 0) {
      fail(429, `This wallet claimed recently. Try again in ${Math.ceil(wait / 60)} min.`);
    }
  }

  const instructions: Instruction[] = [];
  let sol = 0n;
  const [{ value: balance }, { value: sponsorBalance }] = await Promise.all([
    rpc.getBalance(recipient).send(),
    rpc.getBalance(client.payer.address).send(),
  ]);
  if (balance < SOL_FLOOR && sponsorBalance > SPONSOR_RESERVE + SOL_TOP_UP && topUpAllowed()) {
    sol = SOL_TOP_UP;
    instructions.push(
      getTransferSolInstruction({
        source: client.payer,
        destination: recipient,
        amount: lamports(sol),
      }),
    );
  }
  instructions.push(...(await claimFaucet(client.payer, recipient)));

  const result = await client.sendTransaction(instructions);
  if (sol > 0n) globalForFaucet.__vouchFaucetTopUps?.push(Date.now());
  return {
    signature: result.context.signature,
    usdc: config.faucetAmount.toString(),
    sol: sol.toString(),
  };
}
