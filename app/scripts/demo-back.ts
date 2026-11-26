/**
 * Backs a post from one of the demo wallet's accounts, without opening a browser.
 *
 *   pnpm script demo-back <account 1-3> <post address> <usd> [option index]
 *
 * Handy while testing flows that need several supporters. Needs
 * NEXT_PUBLIC_DEMO_WALLET_SEED in `.env.local` (development only).
 */
import { address, createClient } from "@solana/kit";
import { solanaRpc } from "@solana/kit-plugin-rpc";
import { signer } from "@solana/kit-plugin-signer";

import { fetchPost } from "../src/generated/vouch";
import { contribute } from "../src/lib/solana/actions";
import { explorerTxUrl } from "../src/lib/solana/deployment";
import { sendAndConfirm } from "../src/lib/solana/send";
import { demoSigners, RPC_URL, usdc } from "./lib";

const [accountArg, postArg, amountArg, optionArg] = process.argv.slice(2);
const signers = await demoSigners();
const wallet = signers[Number(accountArg) - 1];
if (!wallet || !postArg || !amountArg) {
  console.error("Usage: pnpm script demo-back <account 1-3> <post address> <usd> [option index]");
  process.exit(1);
}

const client = createClient().use(signer(wallet)).use(solanaRpc({ rpcUrl: RPC_URL, transactionConfig: { version: 0 } }));
const postAddress = address(postArg);
const post = await fetchPost(client.rpc, postAddress);
const result = await sendAndConfirm(client, 
  await contribute(
    wallet,
    { address: postAddress, creator: post.data.creator },
    usdc(Number(amountArg)),
    optionArg === undefined ? undefined : { index: Number(optionArg) },
  ),
);
console.log(`Demo ${accountArg} backed "${post.data.title}" with $${amountArg}`);
console.log(explorerTxUrl(result.context.signature));
