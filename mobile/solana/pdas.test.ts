import {
  type Address,
  generateKeyPairSigner,
  getAddressEncoder,
  getProgramDerivedAddress,
  getUtf8Encoder,
} from '@solana/kit'
import { findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from '@solana-program/token'
import { describe, expect, it } from 'vitest'

import { findAuctionPda, findConfigPda, findContributionPda, findProfilePda, findVaultPda } from '@/generated/vouch'

import { PROGRAM_ADDRESS, USDC_MINT } from './deployment'
import {
  auctionPda,
  configPda,
  contributionPda,
  derive,
  profilePda,
  supporterStatsPda,
  usdcAta,
  vaultPda,
} from './pdas'

/**
 * The phone derives addresses with its own SHA-256; these tests hold it to Solana Kit's
 * derivation (WebCrypto) and to the generated client's, for fixed and for random inputs.
 */

const utf8 = getUtf8Encoder()
const bytes = getAddressEncoder()

async function randomAddress(): Promise<Address> {
  return (await generateKeyPairSigner()).address
}

describe('derive', () => {
  it('finds the same address and bump as Solana Kit for random seeds', async () => {
    for (let round = 0; round < 40; round++) {
      const seeds = [utf8.encode(`seed-${round}`), bytes.encode(await randomAddress())]
      const [expected] = await getProgramDerivedAddress({ programAddress: PROGRAM_ADDRESS, seeds })
      expect(derive(seeds)).toBe(expected)
    }
  })

  it('is the config address the program is deployed with', () => {
    expect(configPda()).toBe('82vJofMgsiForcmGvXyAw7KMK1t22AXNBVH4aAx3VGp1')
  })
})

describe('the addresses of a payment', () => {
  it('match the generated client', async () => {
    const post = await randomAddress()
    const supporter = await randomAddress()
    const creator = await randomAddress()

    expect(configPda()).toBe((await findConfigPda())[0])
    expect(profilePda(creator)).toBe((await findProfilePda({ creator }))[0])
    expect(vaultPda(post)).toBe((await findVaultPda({ post }))[0])
    expect(auctionPda(post)).toBe((await findAuctionPda({ post }))[0])
    expect(contributionPda(post, supporter)).toBe((await findContributionPda({ post, supporter }))[0])
    expect(supporterStatsPda(creator, supporter)).toBe(
      (
        await getProgramDerivedAddress({
          programAddress: PROGRAM_ADDRESS,
          seeds: [utf8.encode('supporter'), bytes.encode(creator), bytes.encode(supporter)],
        })
      )[0],
    )
  })

  it('match the token program’s associated account', async () => {
    for (let round = 0; round < 10; round++) {
      const owner = await randomAddress()
      const [expected] = await findAssociatedTokenPda({ mint: USDC_MINT, owner, tokenProgram: TOKEN_PROGRAM_ADDRESS })
      expect(usdcAta(owner)).toBe(expected)
    }
  })
})
