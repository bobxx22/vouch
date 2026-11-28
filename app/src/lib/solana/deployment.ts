import { address } from "@solana/kit";

/**
 * Where the program lives. One place to change when moving clusters.
 */
export type Cluster = "devnet" | "testnet" | "mainnet-beta";

/** The cluster this build talks to. Everything that names a network derives from it. */
export const CLUSTER: Cluster = "devnet" as Cluster;
export const CHAIN = `solana:${CLUSTER === "mainnet-beta" ? "mainnet" : CLUSTER}` as const;

/**
 * A test network: its money is free and the app says so where it matters (the wallet panel,
 * the faucet, the "Test USDC" label). On mainnet none of those marks appear.
 */
export const IS_TEST_NETWORK = CLUSTER !== "mainnet-beta";

/** The network's name where it is worth saying ("devnet"), or `null` on mainnet. */
export const NETWORK_LABEL: string | null = IS_TEST_NETWORK ? CLUSTER : null;

export const PROGRAM_ADDRESS = address("BtDABTrFMY6h2XjnbdcLVLfmTBM9CrCs8Hw6T6L4iCtk");

/** Test token used as USDC on devnet. Its mint authority is the program's config PDA. */
export const USDC_MINT = address("75UvCoSERRgfJknKe7rMgw4DgsS5fba6dVMh1aEPj3Wc");
export const USDC_DECIMALS = 6;
export const USDC_SYMBOL = "USDC";

/** MagicBlock Solana VRF: program and its default oracle queue. */
export const VRF_PROGRAM_ADDRESS = address("Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz");
export const VRF_ORACLE_QUEUE = address("Cuj97ggrhhidhbu39TijNVqE74xvKJ69gDervRUXAxGh");
export const SLOT_HASHES_SYSVAR = address("SysvarS1otHashes111111111111111111111111111");

/** Browser-side RPC. Never put a keyed endpoint here: it ships to every visitor. */
export const PUBLIC_RPC_URL =
  process.env.NEXT_PUBLIC_SOLANA_RPC_URL ?? "https://api.devnet.solana.com";

export function explorerTxUrl(signature: string): string {
  return `https://explorer.solana.com/tx/${signature}?cluster=${CLUSTER}`;
}

export function explorerAddressUrl(target: string): string {
  return `https://explorer.solana.com/address/${target}?cluster=${CLUSTER}`;
}
