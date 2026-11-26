import { address } from "@solana/kit";

/**
 * Where the program lives. One place to change when moving clusters.
 */
export const CLUSTER = "devnet" as const;
export const CHAIN = "solana:devnet" as const;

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
