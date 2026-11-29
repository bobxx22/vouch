/**
 * One-time devnet setup. Safe to re-run: every step first checks what already exists.
 *
 *   pnpm script devnet-setup
 *
 * 1. Creates the test token "Vouch Test Dollar (devnet)" (6 decimals) with on-chain metadata.
 * 2. Hands the mint authority to the program's config PDA, so only the faucet instruction can mint.
 * 3. Initializes the program config (admin = deployer, arbiter = deployer unless ARBITER is set).
 */
import { readFileSync } from "node:fs";

import {
  AccountRole,
  type Address,
  address,
  createKeyPairSignerFromBytes,
  fetchEncodedAccount,
  getAddressEncoder,
  getProgramDerivedAddress,
  getUtf8Encoder,
  type Instruction,
  type TransactionSigner,
} from "@solana/kit";
import { getCreateAccountInstruction } from "@solana-program/system";
import {
  AuthorityType,
  fetchMint,
  getInitializeMint2Instruction,
  getMintSize,
  getSetAuthorityInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";

import { fetchMaybeGlobalConfig, getAdminInitializeConfigInstructionAsync } from "../src/generated/vouch";
import {
  explorerAddressUrl,
  PROGRAM_ADDRESS,
  USDC_DECIMALS,
  USDC_MINT,
} from "../src/lib/solana/deployment";
import { configPda } from "../src/lib/solana/pdas";
import { createDeployerClient, expandHome, usdc } from "./lib";
import { sendAndConfirm } from "../src/lib/solana/send";

const TOKEN_METADATA_PROGRAM = address("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
const SYSTEM_PROGRAM = address("11111111111111111111111111111111");

const TOKEN_NAME = "Vouch Test Dollar (devnet)";
const TOKEN_SYMBOL = "VTD";
/** Off-chain JSON with the icon; can be updated later by the metadata update authority. */
const TOKEN_URI = process.env.TOKEN_METADATA_URI ?? "";

const FAUCET_AMOUNT = usdc(1_000);
const FAUCET_COOLDOWN_SECS = 10n * 60n;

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

/**
 * Metaplex Token Metadata `CreateMetadataAccountV3`, encoded by hand so the script does not
 * need the whole Metaplex SDK for a single instruction.
 */
async function createMetadataInstruction(
  mint: Address,
  authority: TransactionSigner,
): Promise<Instruction> {
  const [metadata] = await getProgramDerivedAddress({
    programAddress: TOKEN_METADATA_PROGRAM,
    seeds: [
      getUtf8Encoder().encode("metadata"),
      getAddressEncoder().encode(TOKEN_METADATA_PROGRAM),
      getAddressEncoder().encode(mint),
    ],
  });
  const data = concat([
    Uint8Array.of(33), // CreateMetadataAccountV3
    borshString(TOKEN_NAME),
    borshString(TOKEN_SYMBOL),
    borshString(TOKEN_URI),
    Uint8Array.of(0, 0), // seller_fee_basis_points
    Uint8Array.of(0), // creators: None
    Uint8Array.of(0), // collection: None
    Uint8Array.of(0), // uses: None
    Uint8Array.of(1), // is_mutable
    Uint8Array.of(0), // collection_details: None
  ]);
  return {
    programAddress: TOKEN_METADATA_PROGRAM,
    accounts: [
      { address: metadata, role: AccountRole.WRITABLE },
      { address: mint, role: AccountRole.READONLY },
      { address: authority.address, role: AccountRole.READONLY_SIGNER, signer: authority },
      { address: authority.address, role: AccountRole.WRITABLE_SIGNER, signer: authority },
      { address: authority.address, role: AccountRole.READONLY },
      { address: SYSTEM_PROGRAM, role: AccountRole.READONLY },
    ],
    data,
  } as Instruction;
}

async function main() {
  const client = await createDeployerClient();
  const deployer = client.payer;
  const config = await configPda();
  console.log(`Deployer  ${deployer.address}`);
  console.log(`Program   ${PROGRAM_ADDRESS}`);
  console.log(`Config    ${config}`);

  // -- 1. mint ---------------------------------------------------------------
  const mintKeypairPath = expandHome(
    process.env.USDC_MINT_KEYPAIR_PATH ?? "~/.config/solana/vouch-usdc-mint.json",
  );
  const mintSigner = await createKeyPairSignerFromBytes(
    Uint8Array.from(JSON.parse(readFileSync(mintKeypairPath, "utf8")) as number[]),
  );
  if (mintSigner.address !== USDC_MINT) {
    throw new Error(
      `Mint keypair ${mintSigner.address} does not match USDC_MINT ${USDC_MINT} in deployment.ts`,
    );
  }

  const mintAccount = await fetchEncodedAccount(client.rpc, USDC_MINT);
  if (!mintAccount.exists) {
    const space = BigInt(getMintSize());
    const lamports = await client.rpc.getMinimumBalanceForRentExemption(space).send();
    const result = await sendAndConfirm(client, [
      getCreateAccountInstruction({
        payer: deployer,
        newAccount: mintSigner,
        lamports,
        space,
        programAddress: TOKEN_PROGRAM_ADDRESS,
      }),
      getInitializeMint2Instruction({
        mint: USDC_MINT,
        decimals: USDC_DECIMALS,
        mintAuthority: deployer.address,
        freezeAuthority: null,
      }),
      await createMetadataInstruction(USDC_MINT, deployer),
    ]);
    console.log(`Created mint ${USDC_MINT} (tx ${result.context.signature})`);
  } else {
    console.log(`Mint ${USDC_MINT} already exists`);
  }

  // -- 2. mint authority -> config PDA ---------------------------------------
  const mint = await fetchMint(client.rpc, USDC_MINT);
  const currentAuthority =
    mint.data.mintAuthority.__option === "Some" ? mint.data.mintAuthority.value : null;
  if (currentAuthority === deployer.address) {
    const result = await sendAndConfirm(client, [
      getSetAuthorityInstruction({
        owned: USDC_MINT,
        owner: deployer,
        authorityType: AuthorityType.MintTokens,
        newAuthority: config,
      }),
    ]);
    console.log(`Mint authority moved to the config PDA (tx ${result.context.signature})`);
  } else if (currentAuthority === config) {
    console.log("Mint authority is already the config PDA");
  } else {
    throw new Error(`Unexpected mint authority: ${currentAuthority}`);
  }

  // -- 3. program config -------------------------------------------------------
  const existingConfig = await fetchMaybeGlobalConfig(client.rpc, config);
  if (!existingConfig.exists) {
    const arbiter = process.env.ARBITER ? address(process.env.ARBITER) : deployer.address;
    const result = await sendAndConfirm(client, [
      await getAdminInitializeConfigInstructionAsync({
        admin: deployer,
        mint: USDC_MINT,
        arbiter,
        faucetAmount: FAUCET_AMOUNT,
        faucetCooldownSecs: FAUCET_COOLDOWN_SECS,
      }),
    ]);
    console.log(`Config initialized (tx ${result.context.signature})`);
  } else {
    console.log(
      `Config already initialized: admin ${existingConfig.data.admin}, arbiter ${existingConfig.data.arbiter}`,
    );
  }

  console.log("\nDone.");
  console.log(`  mint    ${explorerAddressUrl(USDC_MINT)}`);
  console.log(`  config  ${explorerAddressUrl(config)}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
