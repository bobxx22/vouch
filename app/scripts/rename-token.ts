/**
 * Renames the devnet test token so that it no longer carries the name and symbol of a real
 * stablecoin. Wallet scanners treat any token called "USDC" that is not Circle's as a
 * counterfeit and block transactions that move it; an honest name avoids that.
 *
 *   pnpm script rename-token
 *
 * Uses Metaplex Token Metadata `UpdateMetadataAccountV2`; the deployer is the update authority.
 */
import {
  AccountRole,
  getAddressEncoder,
  getProgramDerivedAddress,
  getUtf8Encoder,
  type Instruction,
  address,
} from "@solana/kit";

import { USDC_MINT } from "../src/lib/solana/deployment";
import { sendAndConfirm } from "../src/lib/solana/send";
import { createDeployerClient } from "./lib";

const TOKEN_METADATA_PROGRAM = address("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");

export const TOKEN_NAME = "Vouch Test Dollar (devnet)";
export const TOKEN_SYMBOL = "VTD";

function borshString(value: string): Uint8Array {
  const bytes = new TextEncoder().encode(value);
  const out = new Uint8Array(4 + bytes.length);
  new DataView(out.buffer).setUint32(0, bytes.length, true);
  out.set(bytes, 4);
  return out;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

async function main() {
  const client = await createDeployerClient();
  const authority = client.payer;
  const [metadata] = await getProgramDerivedAddress({
    programAddress: TOKEN_METADATA_PROGRAM,
    seeds: [
      getUtf8Encoder().encode("metadata"),
      getAddressEncoder().encode(TOKEN_METADATA_PROGRAM),
      getAddressEncoder().encode(USDC_MINT),
    ],
  });
  const data = concat([
    Uint8Array.of(15), // UpdateMetadataAccountV2
    Uint8Array.of(1), // data: Some(DataV2)
    borshString(TOKEN_NAME),
    borshString(TOKEN_SYMBOL),
    borshString(""), // uri
    Uint8Array.of(0, 0), // seller_fee_basis_points
    Uint8Array.of(0), // creators: None
    Uint8Array.of(0), // collection: None
    Uint8Array.of(0), // uses: None
    Uint8Array.of(0), // new update authority: None (unchanged)
    Uint8Array.of(0), // primary_sale_happened: None
    Uint8Array.of(0), // is_mutable: None (unchanged)
  ]);
  const instruction = {
    programAddress: TOKEN_METADATA_PROGRAM,
    accounts: [
      { address: metadata, role: AccountRole.WRITABLE },
      { address: authority.address, role: AccountRole.READONLY_SIGNER, signer: authority },
    ],
    data,
  } as Instruction;
  const result = await sendAndConfirm(client, [instruction]);
  console.log(`Token ${USDC_MINT} is now "${TOKEN_NAME}" (${TOKEN_SYMBOL}), tx ${result.context.signature}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
