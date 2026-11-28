import type { Address } from '@solana/kit'
import { fireEvent, waitFor } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/api/client'
import type { SeekerWalletContextValue } from '@/components/seeker-wallet-provider'
import { PostScreen } from '@/features/post/post-screen'
import { ASK, SUPPORTER } from '@/test/fixtures'
import { renderScreen, TEST_SIGNATURE, walletMock } from '@/test/render'

/**
 * A wallet whose state changes while a screen is mounted, like the real provider's: screens
 * that read it re-render when someone connects.
 */
const store = vi.hoisted(() => {
  const listeners = new Set<() => void>()
  return {
    listeners,
    set(next: unknown) {
      this.value = next
      for (const listener of listeners) listener()
    },
    value: undefined as unknown,
  }
})

vi.mock('expo-router', () => ({
  useRouter: () => ({ back: vi.fn(), canGoBack: () => true, dismissAll: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('@/components/seeker-wallet-provider', async () => {
  const { useSyncExternalStore } = await import('react')
  return {
    useSeekerWallet: () =>
      useSyncExternalStore(
        (listener) => {
          store.listeners.add(listener)
          return () => store.listeners.delete(listener)
        },
        () => store.value,
      ),
  }
})
vi.mock('@/api/client', async (original) => {
  const actual = await original<typeof import('@/api/client')>()
  return {
    ...actual,
    api: { ...actual.api, post: vi.fn(), reportTransaction: vi.fn(() => Promise.resolve({})), supporters: vi.fn() },
  }
})
vi.mock('@/api/queries', async (original) => ({
  ...(await original<typeof import('@/api/queries')>()),
  useBalances: () => ({ data: undefined }),
}))

describe('paying before a wallet is connected', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.supporters).mockResolvedValue({ supporters: [] })
    // The answer for a viewer takes a moment, as it does over the network.
    vi.mocked(api.post).mockImplementation(async (_address, viewer) => {
      if (viewer) await new Promise((resolve) => setTimeout(resolve, 60))
      return { contribution: viewer ? { amount: '3000000', approved: false } : null, post: ASK }
    })
  })

  it('keeps the payment on screen when the wallet connects in the middle of it', async () => {
    const sendTransaction: SeekerWalletContextValue['sendTransaction'] = vi.fn(async (build, onStage) => {
      onStage?.('connecting')
      // The wallet app answered: from now on the provider reports an account.
      store.set({ ...walletMock(), sendTransaction })
      await new Promise((resolve) => setTimeout(resolve, 20))
      onStage?.('preparing')
      await build(SUPPORTER as Address)
      onStage?.('wallet')
      await new Promise((resolve) => setTimeout(resolve, 20))
      onStage?.('confirming')
      return TEST_SIGNATURE
    })
    store.set({ ...walletMock({ connected: false }), sendTransaction })

    const screen = await renderScreen(<PostScreen address={ASK.address} />)
    await waitFor(() => expect(screen.getByTestId('post-support')).toBeTruthy())
    await fireEvent.press(screen.getByTestId('post-support'))
    await waitFor(() => expect(screen.getByText('Your wallet opens when you confirm')).toBeTruthy())

    await fireEvent.press(screen.getByTestId('pay-confirm'))

    // The same sheet carries the payment to its end: it was never torn down and started over.
    await waitFor(() => expect(screen.getByText('Confirmed on Solana devnet')).toBeTruthy(), { timeout: 4000 })
    expect(sendTransaction).toHaveBeenCalledTimes(1)
    expect(api.reportTransaction).toHaveBeenCalledWith(TEST_SIGNATURE)
    // And the post now knows who is looking.
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(ASK.address, SUPPORTER))
  })
})
