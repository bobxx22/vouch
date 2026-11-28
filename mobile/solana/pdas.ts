import {
  type Address,
  getAddressEncoder,
  getProgramDerivedAddress,
  getUtf8Encoder,
  type ReadonlyUint8Array,
} from '@solana/kit'
import { findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from '@solana-program/token'

import { PROGRAM_ADDRESS, USDC_MINT } from './deployment'

/**
 * Program-derived addresses the phone needs. Seeds mirror `programs/vouch/src/constants.rs`.
 */

const utf8 = getUtf8Encoder()
const addressBytes = getAddressEncoder()

async function derive(seeds: ReadonlyUint8Array[]): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({ programAddress: PROGRAM_ADDRESS, seeds })
  return pda
}

export function configPda(): Promise<Address> {
  return derive([utf8.encode('config')])
}

export function profilePda(authority: Address): Promise<Address> {
  return derive([utf8.encode('profile'), addressBytes.encode(authority)])
}

export function vaultPda(post: Address): Promise<Address> {
  return derive([utf8.encode('vault'), addressBytes.encode(post)])
}

export function auctionPda(post: Address): Promise<Address> {
  return derive([utf8.encode('auction'), addressBytes.encode(post)])
}

export function contributionPda(post: Address, supporter: Address): Promise<Address> {
  return derive([utf8.encode('contribution'), addressBytes.encode(post), addressBytes.encode(supporter)])
}

export function supporterStatsPda(creator: Address, supporter: Address): Promise<Address> {
  return derive([utf8.encode('supporter'), addressBytes.encode(creator), addressBytes.encode(supporter)])
}

/** Associated token account of `owner` for the app's token. */
export async function usdcAta(owner: Address): Promise<Address> {
  const [ata] = await findAssociatedTokenPda({ owner, mint: USDC_MINT, tokenProgram: TOKEN_PROGRAM_ADDRESS })
  return ata
}
