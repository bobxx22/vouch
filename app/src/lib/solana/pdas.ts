import {
  type Address,
  getAddressEncoder,
  getProgramDerivedAddress,
  getU64Encoder,
  getUtf8Encoder,
  type ReadonlyUint8Array,
} from "@solana/kit";
import { findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";

import { PROGRAM_ADDRESS, USDC_MINT, VRF_PROGRAM_ADDRESS } from "./deployment";

/**
 * Program-derived addresses. Seeds mirror `programs/vouch/src/constants.rs`.
 */

const utf8 = getUtf8Encoder();
const addressBytes = getAddressEncoder();
const u64 = getU64Encoder();

async function derive(
  seeds: ReadonlyUint8Array[],
  programAddress: Address = PROGRAM_ADDRESS,
): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({ programAddress, seeds });
  return pda;
}

export function configPda(): Promise<Address> {
  return derive([utf8.encode("config")]);
}

export function profilePda(authority: Address): Promise<Address> {
  return derive([utf8.encode("profile"), addressBytes.encode(authority)]);
}

export function usernamePda(username: string): Promise<Address> {
  return derive([utf8.encode("username"), utf8.encode(username)]);
}

export function postPda(creator: Address, id: bigint | number): Promise<Address> {
  return derive([utf8.encode("post"), addressBytes.encode(creator), u64.encode(BigInt(id))]);
}

export function vaultPda(post: Address): Promise<Address> {
  return derive([utf8.encode("vault"), addressBytes.encode(post)]);
}

export function auctionPda(post: Address): Promise<Address> {
  return derive([utf8.encode("auction"), addressBytes.encode(post)]);
}

export function contributionPda(post: Address, supporter: Address): Promise<Address> {
  return derive([
    utf8.encode("contribution"),
    addressBytes.encode(post),
    addressBytes.encode(supporter),
  ]);
}

export function supporterStatsPda(creator: Address, supporter: Address): Promise<Address> {
  return derive([
    utf8.encode("supporter"),
    addressBytes.encode(creator),
    addressBytes.encode(supporter),
  ]);
}

export function faucetReceiptPda(recipient: Address): Promise<Address> {
  return derive([utf8.encode("faucet"), addressBytes.encode(recipient)]);
}

/** This program's identity: signs randomness requests. */
export function programIdentityPda(): Promise<Address> {
  return derive([utf8.encode("identity")]);
}

/** The VRF program's identity for this program: signs the randomness callback. */
export function vrfIdentityPda(): Promise<Address> {
  return derive(
    [utf8.encode("identity"), addressBytes.encode(PROGRAM_ADDRESS)],
    VRF_PROGRAM_ADDRESS,
  );
}

/** Associated token account of `owner` for the app's token. */
export async function usdcAta(owner: Address): Promise<Address> {
  const [ata] = await findAssociatedTokenPda({
    owner,
    mint: USDC_MINT,
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
  });
  return ata;
}
