/**
 * End-to-end smoke test against devnet, including the live VRF oracle.
 *
 *   pnpm script devnet-smoke
 *
 * Creates throw-away wallets, funds them from the deployer, then runs:
 *   faucet -> profile -> wheel auction -> backing -> spin -> oracle callback -> verify -> claim
 * and finally sweeps the leftover SOL back to the deployer.
 */
import {
  type Address,
  createClient,
  generateKeyPairSigner,
  type KeyPairSigner,
  lamports,
} from "@solana/kit";
import { solanaRpc } from "@solana/kit-plugin-rpc";
import { signer } from "@solana/kit-plugin-signer";
import { getTransferSolInstruction } from "@solana-program/system";
import { fetchToken } from "@solana-program/token";

import {
  AuctionMode,
  fetchAuction,
  fetchPost,
  fetchProfile,
  PostStatus,
} from "../src/generated/vouch";
import * as actions from "../src/lib/solana/actions";
import { explorerAddressUrl, explorerTxUrl } from "../src/lib/solana/deployment";
import { auctionPda, profilePda, usdcAta } from "../src/lib/solana/pdas";
import { sendAndConfirm } from "../src/lib/solana/send";
import { settleElimination } from "../src/lib/solana/wheel";
import { createDeployerClient, formatUsdc, RPC_URL, sleep, usdc } from "./lib";

function clientFor(wallet: KeyPairSigner) {
  return createClient().use(signer(wallet)).use(solanaRpc({ rpcUrl: RPC_URL, transactionConfig: { version: 0 } }));
}

async function main() {
  const deployer = await createDeployerClient();
  const startBalance = (await deployer.rpc.getBalance(deployer.payer.address).send()).value;

  const creator = await generateKeyPairSigner();
  const backers = await Promise.all([0, 1, 2].map(() => generateKeyPairSigner()));
  console.log(`creator ${creator.address}`);

  try {
    await run(deployer, creator, backers);
  } finally {
    // Sweep leftover SOL back to the deployer, whatever happened above.
    for (const wallet of [creator, ...backers]) {
      await sweep(wallet, deployer.payer.address).catch((error) =>
        console.warn(`could not sweep ${wallet.address}: ${(error as Error).message}`),
      );
    }
  }
  const endBalance = (await deployer.rpc.getBalance(deployer.payer.address).send()).value;
  console.log(
    `smoke test cost ${(Number(startBalance - endBalance) / 1e9).toFixed(4)} SOL (rent of the created accounts)`,
  );
}

async function run(
  deployer: Awaited<ReturnType<typeof createDeployerClient>>,
  creator: KeyPairSigner,
  backers: KeyPairSigner[],
) {

  // Fund the wallets with SOL for rent and fees, and with test USDC from the faucet.
  await sendAndConfirm(deployer, [
    getTransferSolInstruction({
      source: deployer.payer,
      destination: creator.address,
      amount: lamports(40_000_000n),
    }),
    ...backers.map((backer) =>
      getTransferSolInstruction({
        source: deployer.payer,
        destination: backer.address,
        amount: lamports(12_000_000n),
      }),
    ),
  ]);
  for (const backer of backers) {
    await sendAndConfirm(deployer, await actions.claimFaucet(deployer.payer, backer.address));
  }
  console.log("funded 4 wallets");

  // Creator: profile + auction.
  const creatorClient = clientFor(creator);
  const username = `smoke_${Date.now().toString(36)}`;
  await sendAndConfirm(creatorClient, await actions.createProfile(creator, username));
  const profile = await fetchProfile(deployer.rpc, await profilePda(creator.address));

  const options = ["Elden Ring", "Hades II", "Factorio", "Celeste"];
  const { post, instructions } = await actions.createAuction(creator, {
    postId: profile.data.postCount,
    title: "Smoke test: what should I play next?",
    contentHash: new Uint8Array(32),
    deadlineTs: BigInt(Math.floor(Date.now() / 1000) + 3600),
    mode: AuctionMode.WheelElimination,
    options,
    allowViewerOptions: true,
    minContribution: usdc(1),
    newOptionMin: usdc(5),
  });
  await sendAndConfirm(creatorClient, instructions);
  console.log(`auction ${explorerAddressUrl(post)}`);

  // Backers: three existing options, and one viewer-added option.
  const postRef = { address: post, creator: creator.address };
  const backing: [number, number, string?][] = [
    [0, 50],
    [1, 20],
    [4, 8, "Outer Wilds"],
  ];
  for (const [i, [index, amount, newLabel]] of backing.entries()) {
    const backer = backers[i]!;
    await sendAndConfirm(clientFor(backer), 
      await actions.contribute(backer, postRef, usdc(amount), { index, newLabel }),
    );
  }
  await sendAndConfirm(clientFor(backers[0]!), 
    await actions.contribute(backers[0]!, postRef, usdc(125), { index: 3 }),
  );

  const auctionAddress = await auctionPda(post);
  const before = await fetchAuction(deployer.rpc, auctionAddress);
  const amounts = before.data.options.map((option) => option.amount);
  console.log(
    "backing:",
    before.data.options.map((option) => `${option.label}=${formatUsdc(option.amount)}`).join(", "),
  );

  // Spin: one transaction from the creator, then wait for the oracle's callback.
  const spin = await sendAndConfirm(creatorClient, await actions.spinWheel(creator, post));
  const requestedAt = Date.now();
  console.log(`spin requested ${explorerTxUrl(spin.context.signature)}`);

  let settled = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    await sleep(1000);
    const state = await fetchPost(deployer.rpc, post);
    if (state.data.status === PostStatus.Succeeded) {
      settled = true;
      break;
    }
  }
  if (!settled) throw new Error("The oracle did not answer within 60 seconds");
  console.log(`oracle callback landed after ~${((Date.now() - requestedAt) / 1000).toFixed(1)}s`);

  // Verify: recompute the whole wheel locally from the on-chain randomness.
  const after = await fetchAuction(deployer.rpc, auctionAddress);
  const local = settleElimination(amounts, Uint8Array.from(after.data.randomness));
  const onChainOrder = Array.from(after.data.eliminationOrder);
  const matches =
    JSON.stringify(local.eliminationOrder) === JSON.stringify(onChainOrder) &&
    local.winnerIndex === after.data.winnerIndex;
  console.log(
    `knocked out: ${onChainOrder.map((index) => after.data.options[index]!.label).join(" -> ")}`,
  );
  console.log(`winner: ${after.data.options[after.data.winnerIndex]!.label}`);
  console.log(`local recomputation ${matches ? "MATCHES" : "DOES NOT MATCH"} the on-chain result`);
  if (!matches) throw new Error("Wheel verification failed");

  // Claim: everything goes to the creator.
  const claim = await sendAndConfirm(creatorClient, await actions.claim(creator, post));
  const creatorToken = await fetchToken(deployer.rpc, await usdcAta(creator.address));
  console.log(
    `creator claimed ${formatUsdc(creatorToken.data.amount)} USDC ${explorerTxUrl(claim.context.signature)}`,
  );
  if (creatorToken.data.amount !== usdc(203)) throw new Error("Unexpected claim amount");

}

async function sweep(wallet: KeyPairSigner, destination: Address) {
  const client = clientFor(wallet);
  const balance = (await client.rpc.getBalance(wallet.address).send()).value;
  // One signature, no priority fee. The account must end at exactly zero lamports:
  // anything between zero and the rent-exempt minimum is rejected by the runtime.
  const fee = 5_000n;
  if (balance <= fee) return;
  await sendAndConfirm(client, [
    getTransferSolInstruction({
      source: wallet,
      destination,
      amount: lamports(balance - fee),
    }),
  ]);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
