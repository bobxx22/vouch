import type { Address } from '@solana/kit'
import { QueryClient, useQuery } from '@tanstack/react-query'

import { USDC_MINT } from '@/solana/deployment'
import { rpc } from '@/solana/rpc'

import type { PostKindName } from './types'

/** Cache keys, in one place so that a confirmed payment can refresh exactly what it changed. */
export const keys = {
  balances: (address: string) => ['balances', address] as const,
  feed: (kind: PostKindName | undefined) => ['feed', kind ?? 'all'] as const,
  people: (q: string) => ['people', q] as const,
  post: (address: string, viewer: string | undefined) => ['post', address, viewer ?? null] as const,
  postsBy: (wallet: string) => ['posts-by', wallet] as const,
  profile: (handle: string) => ['profile', handle.toLowerCase()] as const,
  suggested: () => ['people-suggested'] as const,
  support: (wallet: string, creator: string) => ['support', wallet, creator] as const,
  supporters: (address: string) => ['supporters', address] as const,
}

export type Balances = {
  /** Lamports. */
  sol: bigint
  /** Base units of the app's USDC. */
  usdc: bigint
}

async function readBalances(address: Address): Promise<Balances> {
  const [sol, tokens] = await Promise.all([
    rpc.getBalance(address, { commitment: 'confirmed' }).send(),
    rpc
      .getTokenAccountsByOwner(address, { mint: USDC_MINT }, { commitment: 'confirmed', encoding: 'jsonParsed' })
      .send(),
  ])
  const usdc = tokens.value.reduce((sum, entry) => sum + BigInt(entry.account.data.parsed.info.tokenAmount.amount), 0n)
  return { sol: sol.value, usdc }
}

/** SOL and USDC of a wallet, read straight from the cluster. */
export function useBalances(address: Address | undefined) {
  return useQuery({
    enabled: Boolean(address),
    queryFn: () => readBalances(address!),
    queryKey: keys.balances(address ?? ''),
    refetchInterval: 30_000,
  })
}

/** After money moved: everything that shows amounts is stale. */
export function refreshAfterPayment(client: QueryClient): void {
  for (const key of ['balances', 'feed', 'post', 'posts-by', 'profile', 'support', 'supporters']) {
    void client.invalidateQueries({ queryKey: [key] })
  }
}
