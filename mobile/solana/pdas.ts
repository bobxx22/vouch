import { sha256 } from '@noble/hashes/sha2.js'
import {
  type Address,
  getAddressDecoder,
  getAddressEncoder,
  getUtf8Encoder,
  isOffCurveAddress,
  type ReadonlyUint8Array,
} from '@solana/kit'
import { ASSOCIATED_TOKEN_PROGRAM_ADDRESS, TOKEN_PROGRAM_ADDRESS } from '@solana-program/token'

import { PROGRAM_ADDRESS, USDC_MINT } from './deployment'

/**
 * Program-derived addresses the phone needs. Seeds mirror `programs/vouch/src/constants.rs`.
 *
 * The derivation is the chain's own `find_program_address`, written out in plain JavaScript:
 * SHA-256 over the seeds, a bump counted down from 255, the program address and a marker, until
 * the hash is not a point on the ed25519 curve. Doing the hashing here (instead of through
 * WebCrypto, as Solana Kit's helper does) keeps every payment independent of a native crypto
 * module; the tests check each address against Kit's own derivation.
 */

const utf8 = getUtf8Encoder()
const addressBytes = getAddressEncoder()
const addressOf = getAddressDecoder()
const MARKER = utf8.encode('ProgramDerivedAddress')

export function derive(seeds: ReadonlyUint8Array[], programAddress: Address = PROGRAM_ADDRESS): Address {
  const program = addressBytes.encode(programAddress)
  const seedLength = seeds.reduce((total, seed) => total + seed.length, 0)
  const input = new Uint8Array(seedLength + 1 + program.length + MARKER.length)
  let offset = 0
  for (const seed of seeds) {
    input.set(seed, offset)
    offset += seed.length
  }
  input.set(program, offset + 1)
  input.set(MARKER, offset + 1 + program.length)
  for (let bump = 255; bump >= 0; bump--) {
    input[offset] = bump
    const candidate = addressOf.decode(sha256(input))
    if (isOffCurveAddress(candidate)) return candidate
  }
  throw new Error('These seeds have no program-derived address.')
}

export function configPda(): Address {
  return derive([utf8.encode('config')])
}

export function profilePda(authority: Address): Address {
  return derive([utf8.encode('profile'), addressBytes.encode(authority)])
}

export function vaultPda(post: Address): Address {
  return derive([utf8.encode('vault'), addressBytes.encode(post)])
}

export function auctionPda(post: Address): Address {
  return derive([utf8.encode('auction'), addressBytes.encode(post)])
}

export function contributionPda(post: Address, supporter: Address): Address {
  return derive([utf8.encode('contribution'), addressBytes.encode(post), addressBytes.encode(supporter)])
}

export function supporterStatsPda(creator: Address, supporter: Address): Address {
  return derive([utf8.encode('supporter'), addressBytes.encode(creator), addressBytes.encode(supporter)])
}

/** Associated token account of `owner` for the app's token. */
export function usdcAta(owner: Address): Address {
  return derive(
    [addressBytes.encode(owner), addressBytes.encode(TOKEN_PROGRAM_ADDRESS), addressBytes.encode(USDC_MINT)],
    ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
  )
}
