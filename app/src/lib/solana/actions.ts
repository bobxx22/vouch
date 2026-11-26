import type { Address, Instruction, TransactionSigner } from "@solana/kit";
import {
  getCreateAssociatedTokenIdempotentInstructionAsync,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";

import {
  type AuctionMode,
  type FundingMode,
  getArbiterResolveDisputeInstructionAsync,
  getCreatorAddOptionInstructionAsync,
  getCreatorCancelPostInstructionAsync,
  getCreatorClaimInstructionAsync,
  getCreatorCreateAskInstructionAsync,
  getCreatorCreateAuctionInstructionAsync,
  getCreatorCreatePromiseInstructionAsync,
  getCreatorSettleAuctionInstructionAsync,
  getCreatorSpinWheelInstructionAsync,
  getCreatorSubmitProofInstruction,
  getPublicClaimFaucetInstructionAsync,
  getPublicRefundSupporterInstructionAsync,
  getSupporterApproveProofInstructionAsync,
  getSupporterContributeInstruction,
  getSupporterDisputeProofInstructionAsync,
  getSupporterTipCreatorInstructionAsync,
  getUserCreateProfileInstructionAsync,
} from "@/generated/vouch";

import { USDC_MINT } from "./deployment";
import {
  auctionPda,
  configPda,
  contributionPda,
  postPda,
  profilePda,
  supporterStatsPda,
  usdcAta,
  vaultPda,
} from "./pdas";

/**
 * Instruction builders for every user action.
 *
 * Each returns the full list of instructions for one transaction, including the idempotent
 * creation of token accounts that may not exist yet. The same builders serve the web app
 * (wallet signs), the Blink endpoints (server builds, wallet signs later) and the scripts.
 */

/** Creates `owner`'s USDC token account if it is missing. No-op otherwise. */
async function ensureUsdcAccount(payer: TransactionSigner, owner: Address): Promise<Instruction> {
  return await getCreateAssociatedTokenIdempotentInstructionAsync({
    payer,
    owner,
    mint: USDC_MINT,
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
  });
}

// ---------------------------------------------------------------------------
// Faucet and profile
// ---------------------------------------------------------------------------

/** Mints test USDC to `recipient`. Anyone can pay for it. */
export async function claimFaucet(
  payer: TransactionSigner,
  recipient: Address,
): Promise<Instruction[]> {
  return [
    await ensureUsdcAccount(payer, recipient),
    await getPublicClaimFaucetInstructionAsync({
      payer,
      recipient,
      mint: USDC_MINT,
      recipientToken: await usdcAta(recipient),
    }),
  ];
}

export async function createProfile(
  authority: TransactionSigner,
  username: string,
): Promise<Instruction[]> {
  return [await getUserCreateProfileInstructionAsync({ authority, username })];
}

// ---------------------------------------------------------------------------
// Creating posts
// ---------------------------------------------------------------------------

type NewPost = {
  /** The creator's current `post_count`: the id the new post will get. */
  postId: bigint;
  title: string;
  /** SHA-256 of the off-chain content. */
  contentHash: Uint8Array;
  deadlineTs: bigint;
};

export async function createAsk(
  creator: TransactionSigner,
  args: NewPost & { goalAmount: bigint; fundingMode: FundingMode },
): Promise<{ post: Address; instructions: Instruction[] }> {
  const post = await postPda(creator.address, args.postId);
  return {
    post,
    instructions: [
      await getCreatorCreateAskInstructionAsync({
        creator,
        post,
        mint: USDC_MINT,
        title: args.title,
        contentHash: args.contentHash,
        goalAmount: args.goalAmount,
        deadlineTs: args.deadlineTs,
        fundingMode: args.fundingMode,
      }),
    ],
  };
}

export async function createPromise(
  creator: TransactionSigner,
  args: NewPost & {
    goalAmount: bigint;
    bondAmount: bigint;
    deliverySecs: bigint;
    reviewSecs: bigint;
  },
): Promise<{ post: Address; instructions: Instruction[] }> {
  const post = await postPda(creator.address, args.postId);
  return {
    post,
    instructions: [
      await getCreatorCreatePromiseInstructionAsync({
        creator,
        post,
        creatorToken: await usdcAta(creator.address),
        mint: USDC_MINT,
        title: args.title,
        contentHash: args.contentHash,
        goalAmount: args.goalAmount,
        deadlineTs: args.deadlineTs,
        bondAmount: args.bondAmount,
        deliverySecs: args.deliverySecs,
        reviewSecs: args.reviewSecs,
      }),
    ],
  };
}

/** Labels that go into the creation instruction; the rest are added one by one after it. */
const OPTIONS_IN_CREATE = 8;
/** Largest transaction we build on purpose. The network's limit is 1232 bytes. */
const SAFE_TRANSACTION_BYTES = 1150;
/** Measured size of an auction-creation transaction before its title and option labels. */
const CREATE_AUCTION_BASE_BYTES = 563;
/** What a label costs inside the creation instruction, and as an instruction of its own. */
const LABEL_IN_CREATE_BYTES = 4;
const LABEL_AS_INSTRUCTION_BYTES = 18;

const utf8 = new TextEncoder();
function byteLength(text: string): number {
  return utf8.encode(text).length;
}

/**
 * Sixteen options with long labels do not fit into one transaction. `instructions` is the
 * transaction that creates the auction with as many options as fit; `followUp` holds the
 * transactions that add the remaining ones, to be sent after the first is confirmed.
 * With ordinary labels everything fits and `followUp` is empty.
 */
export async function createAuction(
  creator: TransactionSigner,
  args: NewPost & {
    mode: AuctionMode;
    options: string[];
    allowViewerOptions: boolean;
    minContribution: bigint;
    newOptionMin: bigint;
  },
): Promise<{ post: Address; instructions: Instruction[]; followUp: Instruction[][] }> {
  const post = await postPda(creator.address, args.postId);
  const inCreate = args.options.slice(0, OPTIONS_IN_CREATE);
  const instructions: Instruction[] = [
    await getCreatorCreateAuctionInstructionAsync({
      creator,
      post,
      mint: USDC_MINT,
      title: args.title,
      contentHash: args.contentHash,
      deadlineTs: args.deadlineTs,
      mode: args.mode,
      options: inCreate,
      allowViewerOptions: args.allowViewerOptions,
      minContribution: args.minContribution,
      newOptionMin: args.newOptionMin,
    }),
  ];
  let size =
    CREATE_AUCTION_BASE_BYTES +
    byteLength(args.title) +
    inCreate.reduce((sum, label) => sum + LABEL_IN_CREATE_BYTES + byteLength(label), 0);

  // Options keep their order: once one has to wait for the second transaction, the rest do too.
  const later: Instruction[] = [];
  for (const label of args.options.slice(OPTIONS_IN_CREATE)) {
    const instruction = await getCreatorAddOptionInstructionAsync({ creator, post, label });
    const cost = LABEL_AS_INSTRUCTION_BYTES + byteLength(label);
    if (later.length === 0 && size + cost <= SAFE_TRANSACTION_BYTES) {
      instructions.push(instruction);
      size += cost;
    } else {
      later.push(instruction);
    }
  }
  return { post, instructions, followUp: later.length > 0 ? [later] : [] };
}

export async function addOption(
  creator: TransactionSigner,
  post: Address,
  label: string,
): Promise<Instruction[]> {
  return [await getCreatorAddOptionInstructionAsync({ creator, post, label })];
}

// ---------------------------------------------------------------------------
// Money in
// ---------------------------------------------------------------------------

export type PostRef = {
  address: Address;
  creator: Address;
};

/**
 * Contributes to a post. For auctions pass the option to back; pass `newLabel` as well to
 * introduce a new option (its index must be the current number of options).
 */
export async function contribute(
  supporter: TransactionSigner,
  post: PostRef,
  amount: bigint,
  option?: { index: number; newLabel?: string },
): Promise<Instruction[]> {
  // The synchronous builder is used on purpose: the generated async one fills in the auction
  // PDA whenever the optional `auction` slot is left empty, which is wrong for asks and
  // promises. Leaving it out here makes the client pass Anchor's "no account" marker instead.
  return [
    getSupporterContributeInstruction({
      supporter,
      config: await configPda(),
      post: post.address,
      auction: option ? await auctionPda(post.address) : undefined,
      vault: await vaultPda(post.address),
      supporterToken: await usdcAta(supporter.address),
      contribution: await contributionPda(post.address, supporter.address),
      supporterStats: await supporterStatsPda(post.creator, supporter.address),
      mint: USDC_MINT,
      amount,
      optionIndex: option ? option.index : null,
      newOptionLabel: option?.newLabel ?? null,
    }),
  ];
}

/** Sends USDC straight to a creator and counts it as support. */
export async function tip(
  supporter: TransactionSigner,
  creator: Address,
  amount: bigint,
): Promise<Instruction[]> {
  return [
    await ensureUsdcAccount(supporter, creator),
    await getSupporterTipCreatorInstructionAsync({
      supporter,
      creatorProfile: await profilePda(creator),
      creatorToken: await usdcAta(creator),
      supporterToken: await usdcAta(supporter.address),
      supporterStats: await supporterStatsPda(creator, supporter.address),
      mint: USDC_MINT,
      amount,
    }),
  ];
}

// ---------------------------------------------------------------------------
// Money out
// ---------------------------------------------------------------------------

export async function claim(creator: TransactionSigner, post: Address): Promise<Instruction[]> {
  return [
    await ensureUsdcAccount(creator, creator.address),
    await getCreatorClaimInstructionAsync({
      creator,
      post,
      creatorToken: await usdcAta(creator.address),
      mint: USDC_MINT,
    }),
  ];
}

/** Refunds `supporter`. `payer` only pays the fee and may be anyone. */
export async function refund(
  payer: TransactionSigner,
  post: PostRef,
  supporter: Address,
): Promise<Instruction[]> {
  return [
    await ensureUsdcAccount(payer, supporter),
    await getPublicRefundSupporterInstructionAsync({
      supporter,
      post: post.address,
      creatorProfile: await profilePda(post.creator),
      supporterStats: await supporterStatsPda(post.creator, supporter),
      supporterToken: await usdcAta(supporter),
      mint: USDC_MINT,
    }),
  ];
}

export async function cancelPost(creator: TransactionSigner, post: Address): Promise<Instruction[]> {
  return [await getCreatorCancelPostInstructionAsync({ creator, post })];
}

// ---------------------------------------------------------------------------
// Promise review
// ---------------------------------------------------------------------------

export async function submitProof(
  creator: TransactionSigner,
  post: Address,
  proofHash: Uint8Array,
): Promise<Instruction[]> {
  return [getCreatorSubmitProofInstruction({ creator, post, proofHash })];
}

export async function approveProof(
  supporter: TransactionSigner,
  post: Address,
): Promise<Instruction[]> {
  return [await getSupporterApproveProofInstructionAsync({ supporter, post })];
}

export async function disputeProof(
  supporter: TransactionSigner,
  post: Address,
  reasonHash: Uint8Array,
): Promise<Instruction[]> {
  return [await getSupporterDisputeProofInstructionAsync({ supporter, post, reasonHash })];
}

export async function resolveDispute(
  arbiter: TransactionSigner,
  post: PostRef,
  creatorWins: boolean,
): Promise<Instruction[]> {
  return [
    await getArbiterResolveDisputeInstructionAsync({
      arbiter,
      post: post.address,
      creatorProfile: await profilePda(post.creator),
      creatorWins,
    }),
  ];
}

// ---------------------------------------------------------------------------
// Auction finish
// ---------------------------------------------------------------------------

/** Requests verifiable randomness; the oracle settles the auction through the callback. */
export async function spinWheel(creator: TransactionSigner, post: Address): Promise<Instruction[]> {
  return [await getCreatorSpinWheelInstructionAsync({ creator, post })];
}

/** Settles an auction that needs no randomness (`TopWins`, or a single backed option). */
export async function settleAuction(
  creator: TransactionSigner,
  post: Address,
): Promise<Instruction[]> {
  return [await getCreatorSettleAuctionInstructionAsync({ creator, post })];
}
