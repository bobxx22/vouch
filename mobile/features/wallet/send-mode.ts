import { useSyncExternalStore } from 'react'

/**
 * Who puts a signed transaction on the network.
 *
 * - `app`: the wallet only signs; Vouch broadcasts, re-sends and confirms through its own RPC.
 *   The default: it does not depend on which cluster the wallet app happens to be set to.
 * - `wallet`: the wallet signs and sends; Vouch only waits for the signature to confirm. The way
 *   out when a wallet does not hand a signed transaction back.
 */
export type SendMode = 'app' | 'wallet'

let current: SendMode = 'app'
const listeners = new Set<() => void>()

export function getSendMode(): SendMode {
  return current
}

export function setSendMode(next: SendMode): void {
  if (next === current) return
  current = next
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSendMode(): SendMode {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => current,
  )
}
