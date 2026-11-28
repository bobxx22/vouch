import { type Address, createNoopSigner, type Instruction } from '@solana/kit'
import { getCreateAssociatedTokenIdempotentInstructionAsync, TOKEN_PROGRAM_ADDRESS } from '@solana-program/token'

import { getSupporterContributeInstruction, getSupporterTipCreatorInstructionAsync } from '@/generated/vouch'

import { USDC_MINT } from './deployment'
import { auctionPda, configPda, contributionPda, profilePda, supporterStatsPda, usdcAta, vaultPda } from './pdas'

/**
 * Instruction builders for the two payments the phone makes, built with the same generated
 * program client as the web app (`app/src/lib/solana/actions.ts`).
 *
 * The wallet app signs, not this process, so the supporter is passed as a signer that only
 * marks the account as "signs this transaction": the signature slot stays empty until Mobile
 * Wallet Adapter hands the transaction to the wallet.
 */

export type PostRef = {
  address: Address
  creator: Address
}

/**
 * Moves USDC into the post's escrow vault. For auctions pass the option to back.
 */
export async function contribute(
  supporterAddress: Address,
  post: PostRef,
  amount: bigint,
  option?: { index: number },
): Promise<Instruction[]> {
  const supporter = createNoopSigner(supporterAddress)
  // The synchronous builder on purpose: the async one fills in the auction PDA whenever the
  // optional `auction` slot is left empty, which is wrong for asks and promises.
  return [
    getSupporterContributeInstruction({
      supporter,
      config: await configPda(),
      post: post.address,
      auction: option ? await auctionPda(post.address) : undefined,
      vault: await vaultPda(post.address),
      supporterToken: await usdcAta(supporterAddress),
      contribution: await contributionPda(post.address, supporterAddress),
      supporterStats: await supporterStatsPda(post.creator, supporterAddress),
      mint: USDC_MINT,
      amount,
      optionIndex: option ? option.index : null,
      newOptionLabel: null,
    }),
  ]
}

/** Sends USDC straight to a creator and counts it as support (it can unlock their stories). */
export async function tip(supporterAddress: Address, creator: Address, amount: bigint): Promise<Instruction[]> {
  const supporter = createNoopSigner(supporterAddress)
  return [
    // The creator's token account may not exist yet; creating it twice is a no-op.
    await getCreateAssociatedTokenIdempotentInstructionAsync({
      payer: supporter,
      owner: creator,
      mint: USDC_MINT,
      tokenProgram: TOKEN_PROGRAM_ADDRESS,
    }),
    await getSupporterTipCreatorInstructionAsync({
      supporter,
      creatorProfile: await profilePda(creator),
      creatorToken: await usdcAta(creator),
      supporterToken: await usdcAta(supporterAddress),
      supporterStats: await supporterStatsPda(creator, supporterAddress),
      mint: USDC_MINT,
      amount,
    }),
  ]
}
