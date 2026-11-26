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
 * The USDC part is rate-limited on-chain (per-wallet cooldown). The SOL part is limited here,
 * and it does not wait for the USDC cooldown: a creator who ran out of SOL for account rent
 * can come back for more straight away.
 */

/** A wallet below this balance gets topped up (a wheel auction needs about 0.0096 SOL of rent). */
const SOL_FLOOR = 10_000_000n;
/** Size of a top-up: covers a profile, four posts and several contributions. */
const SOL_TOP_UP = 20_000_000n;
/** The sponsor never spends below this, so one abuser cannot drain it completely. */
const SPONSOR_RESERVE = 50_000_000n;

const WINDOW_MS = 60 * 60 * 1000;
const MAX_TOP_UPS_PER_WINDOW = 40;
const MAX_TOP_UPS_PER_WALLET = 4;

async function buildClient() {
  const bytes = faucetKeypairBytes();
  if (!bytes) return undefined;
  const sponsor = await createKeyPairSignerFromBytes(bytes);
  return createClient().use(signer(sponsor)).use(solanaRpc({ rpcUrl: SERVER_RPC_URL }));
}

type SponsorClient = NonNullable<Awaited<ReturnType<typeof buildClient>>>;

const globalForFaucet = globalThis as unknown as {
  __vouchFaucet?: Promise<SponsorClient | undefined>;
  __vouchFaucetTopUps?: { at: number; wallet: string }[];
};

function sponsorClient(): Promise<SponsorClient | undefined> {
  globalForFaucet.__vouchFaucet ??= buildClient();
  return globalForFaucet.__vouchFaucet;
}

function topUpAllowed(wallet: string): boolean {
  const now = Date.now();
  const recent = (globalForFaucet.__vouchFaucetTopUps ?? []).filter(
    (entry) => now - entry.at < WINDOW_MS,
  );
  globalForFaucet.__vouchFaucetTopUps = recent;
  return (
    recent.length < MAX_TOP_UPS_PER_WINDOW &&
    recent.filter((entry) => entry.wallet === wallet).length < MAX_TOP_UPS_PER_WALLET
  );
}

export type FaucetResult = {
  signature: string;
  /** Base units of test USDC sent; "0" while the wallet's cooldown is running. */
  usdc: string;
  /** Lamports sent for fees and rent; "0" when the wallet had enough. */
  sol: string;
  /** Seconds until this wallet can claim USDC again (0 when it just did, or can now). */
  usdcWaitSecs: number;
};

export async function sponsorFaucet(recipient: Address): Promise<FaucetResult> {
  const client = await sponsorClient();
  if (!client) fail(503, "The sponsored faucet is not configured. Claim with your own wallet instead.");

  const config = await getConfig();
  if (!config || config.faucetAmount === 0n) fail(503, "The faucet is switched off.");

  // The on-chain cooldown for USDC, checked up front so that it becomes a friendly message
  // instead of a failed transaction.
  let usdcWaitSecs = 0;
  const receipt = await fetchMaybeFaucetReceipt(rpc, await faucetReceiptPda(recipient));
  if (receipt.exists && receipt.data.totalClaimed > 0n) {
    const nextClaim = Number(receipt.data.lastClaimTs + config.faucetCooldownSecs);
    usdcWaitSecs = Math.max(0, nextClaim - Math.floor(Date.now() / 1000));
  }

  const [{ value: balance }, { value: sponsorBalance }] = await Promise.all([
    rpc.getBalance(recipient).send(),
    rpc.getBalance(client.payer.address).send(),
  ]);
  const sol =
    balance < SOL_FLOOR && sponsorBalance > SPONSOR_RESERVE + SOL_TOP_UP && topUpAllowed(recipient)
      ? SOL_TOP_UP
      : 0n;

  if (usdcWaitSecs > 0 && sol === 0n) {
    fail(
      429,
      balance < SOL_FLOOR
        ? "The faucet has no SOL to spare right now. Try again later."
        : `This wallet claimed recently. Try again in ${Math.ceil(usdcWaitSecs / 60)} min.`,
    );
  }

  const instructions: Instruction[] = [];
  if (sol > 0n) {
    instructions.push(
      getTransferSolInstruction({
        source: client.payer,
        destination: recipient,
        amount: lamports(sol),
      }),
    );
  }
  const sendsUsdc = usdcWaitSecs === 0;
  if (sendsUsdc) instructions.push(...(await claimFaucet(client.payer, recipient)));

  const result = await client.sendTransaction(instructions);
  if (sol > 0n) {
    (globalForFaucet.__vouchFaucetTopUps ??= []).push({ at: Date.now(), wallet: recipient });
  }
  return {
    signature: result.context.signature,
    usdc: sendsUsdc ? config.faucetAmount.toString() : "0",
    sol: sol.toString(),
    usdcWaitSecs,
  };
}
