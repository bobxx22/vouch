import { useSyncExternalStore } from 'react'

export type TabName = 'feed' | 'people' | 'wallet'

/**
 * Which of the three home panes is open. It lives outside the component tree so that a
 * pushed screen can say "show the wallet" (for the faucet) before it pops back to home.
 */
let current: TabName = 'feed'
const listeners = new Set<() => void>()

export function getTab(): TabName {
  return current
}

export function setTab(next: TabName): void {
  if (next === current) return
  current = next
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useTab(): TabName {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => current,
  )
}
