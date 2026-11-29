import { type Address, createNoopSigner, type Instruction } from '@solana/kit'
import { getCreateAssociatedTokenIdempotentInstruction, TOKEN_PROGRAM_ADDRESS } from '@solana-program/token'

import { getSupporterContributeInstruction, getSupporterTipCreatorInstruction } from '@/generated/vouch'

import { USDC_MINT } from './deployment'
import { auctionPda, configPda, contributionPda, profilePda, supporterStatsPda, usdcAta, vaultPda } from './pdas'

/**
 * Instruction builders for the two payments the phone makes, built with the same generated
 * program client as the web app (`app/src/lib/solana/actions.ts`).
 *
 * The wallet app signs, not this process, so the supporter is passed as a signer that only
 * marks the account as "signs this transaction": the signature slot stays empty until Mobile
 * Wallet Adapter hands the transaction to the wallet.
 *
 * Every account is named explicitly (the synchronous builders), with the addresses derived in
 * `pdas.ts`. The builders are `async` only so that callers treat them like the web app's.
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
  return [
    getSupporterContributeInstruction({
      supporter: createNoopSigner(supporterAddress),
      config: configPda(),
      post: post.address,
      // Left out for asks and promises: the client then passes Anchor's "no account" marker.
      auction: option ? auctionPda(post.address) : undefined,
      vault: vaultPda(post.address),
      supporterToken: usdcAta(supporterAddress),
      contribution: contributionPda(post.address, supporterAddress),
      supporterStats: supporterStatsPda(post.creator, supporterAddress),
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
  const creatorToken = usdcAta(creator)
  return [
    // The creator's token account may not exist yet; creating it twice is a no-op.
    getCreateAssociatedTokenIdempotentInstruction({
      payer: supporter,
      ata: creatorToken,
      owner: creator,
      mint: USDC_MINT,
      tokenProgram: TOKEN_PROGRAM_ADDRESS,
    }),
    getSupporterTipCreatorInstruction({
      supporter,
      config: configPda(),
      creatorProfile: profilePda(creator),
      creatorToken,
      supporterToken: usdcAta(supporterAddress),
      supporterStats: supporterStatsPda(creator, supporterAddress),
      mint: USDC_MINT,
      amount,
    }),
  ]
}
