import { createDefaultRpcTransport, createSolanaRpcFromTransport, type RpcTransport } from '@solana/kit'

import { AppConfig } from '@/constants/app-config'

/**
 * One RPC client for the whole app, over plain HTTP.
 *
 * Requests go to the Vouch API's proxy first. When it cannot be reached or refuses (a cold
 * start that times out, a rate limit), the same request is repeated on the public devnet
 * endpoint, so a payment never depends on a single endpoint staying healthy.
 */
const primary = createDefaultRpcTransport({ url: AppConfig.rpcUrl })
const fallback =
  AppConfig.fallbackRpcUrl === AppConfig.rpcUrl ? null : createDefaultRpcTransport({ url: AppConfig.fallbackRpcUrl })

const transport = (async (config: Parameters<RpcTransport>[0]) => {
  try {
    return await primary(config)
  } catch (error) {
    if (!fallback || config.signal?.aborted) throw error
    return await fallback(config)
  }
}) as RpcTransport

export const rpc = createSolanaRpcFromTransport(transport)
