import { address } from '@solana/kit'

/**
 * Where the program lives. The same values as `app/src/lib/solana/deployment.ts` in the web app.
 */
export const CLUSTER = 'devnet'
export const CHAIN = 'solana:devnet'

export const PROGRAM_ADDRESS = address('BtDABTrFMY6h2XjnbdcLVLfmTBM9CrCs8Hw6T6L4iCtk')

/** Test token used as USDC on devnet. Its mint authority is the program's config PDA. */
export const USDC_MINT = address('75UvCoSERRgfJknKe7rMgw4DgsS5fba6dVMh1aEPj3Wc')
export const USDC_DECIMALS = 6

export function explorerTxUrl(signature: string): string {
  return `https://explorer.solana.com/tx/${signature}?cluster=${CLUSTER}`
}

export function explorerAddressUrl(target: string): string {
  return `https://explorer.solana.com/address/${target}?cluster=${CLUSTER}`
}
