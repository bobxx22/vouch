import type { Address, Signature } from '@solana/kit'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react-native'
import { ReactElement } from 'react'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { vi } from 'vitest'

import type { SeekerWalletContextValue } from '@/components/seeker-wallet-provider'

import { SUPPORTER } from './fixtures'

/**
 * Renders a screen with the providers it relies on. React Query has no retries and no cache
 * shared between tests, so a failing request fails the test at once instead of hanging it.
 * `render` is async in React Native Testing Library 14: always await this helper.
 */
export async function renderScreen(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { gcTime: 0, retry: false, staleTime: 0 } },
  })
  const screen = await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { height: 800, width: 400, x: 0, y: 0 },
        insets: { bottom: 24, left: 0, right: 0, top: 32 },
      }}
    >
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </SafeAreaProvider>,
  )
  return Object.assign(screen, { queryClient })
}

export const TEST_SIGNATURE =
  '5VERv8NMvzbJMEkV8xnrLkEaWRtSz9CosKDYjCJjBRnbJLgp8uirBgmQpjKhoR4tjF3ZpRzrFmBV6UjKdiSZkQUW' as Signature

/**
 * A stand-in for `useSeekerWallet()`: the seam that replaces the wallet app. No device, no
 * Mobile Wallet Adapter session and no RPC are involved; the screens above it are the real ones.
 */
export function walletMock(options: { connected?: boolean } = {}): SeekerWalletContextValue {
  const account = options.connected === false ? undefined : { address: SUPPORTER as Address, label: 'Test wallet' }
  return {
    account,
    availability: 'other',
    chain: 'solana:devnet',
    connect: vi.fn(() => Promise.resolve({ address: SUPPORTER as Address, label: 'Test wallet' })),
    disconnect: vi.fn(() => Promise.resolve()),
    identity: { name: 'Vouch', uri: 'https://example.com' },
    restoring: false,
    sendTransaction: vi.fn(async (build, onStage) => {
      onStage?.('preparing')
      await build(SUPPORTER as Address)
      onStage?.('wallet')
      onStage?.('confirming')
      return TEST_SIGNATURE
    }),
  }
}
