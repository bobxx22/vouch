import { act, fireEvent, waitFor } from '@testing-library/react-native'
import { DeviceEventEmitter } from 'react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/api/client'
import HomeScreen from '@/app/index'
import { setTab } from '@/features/home/tab-store'
import { ASK } from '@/test/fixtures'
import { renderScreen, walletMock } from '@/test/render'

vi.mock('expo-router', async () => {
  const { useEffect } = await import('react')
  return {
    // In the tests home is always the screen in front.
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
    useRouter: () => ({ push: vi.fn() }),
  }
})
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => walletMock({ connected: false }) }))
vi.mock('@/api/client', async (original) => {
  const actual = await original<typeof import('@/api/client')>()
  return {
    ...actual,
    api: {
      ...actual.api,
      feed: vi.fn(() => Promise.resolve({ nextCursor: null, posts: [] })),
      profile: vi.fn(() => Promise.reject(new Error('offline'))),
      suggestedPeople: vi.fn(() => Promise.resolve({ people: [] })),
    },
  }
})
vi.mock('@/api/queries', async (original) => ({
  ...(await original<typeof import('@/api/queries')>()),
  useBalances: () => ({ data: undefined, isError: false, refetch: vi.fn() }),
}))

describe('HomeScreen', () => {
  beforeEach(() => {
    setTab('feed')
    vi.mocked(api.feed).mockResolvedValue({ nextCursor: null, posts: [ASK] })
  })

  it('keeps the three panes mounted and shows one', async () => {
    const screen = await renderScreen(<HomeScreen />)
    await waitFor(() => expect(screen.getByText('A second monitor for streaming code')).toBeTruthy())

    expect(screen.queryByTestId('feed-list')).not.toBeNull()
    // The other two are mounted but not shown: the default queries skip hidden elements.
    expect(screen.queryByTestId('people-search')).toBeNull()
    expect(screen.queryByTestId('wallet-connect')).toBeNull()
    expect(screen.getByTestId('people-search', { includeHiddenElements: true })).toBeTruthy()
    expect(screen.getByTestId('wallet-connect', { includeHiddenElements: true })).toBeTruthy()

    await fireEvent.press(screen.getByTestId('tab-wallet'))
    expect(screen.queryByTestId('wallet-connect')).not.toBeNull()
    expect(screen.queryByTestId('feed-list')).toBeNull()

    await fireEvent.press(screen.getByTestId('tab-people'))
    expect(screen.queryByTestId('people-search')).not.toBeNull()
  })

  it('opens the wallet from the pill in the feed and when another screen asks for it', async () => {
    const screen = await renderScreen(<HomeScreen />)
    await waitFor(() => expect(screen.getByTestId('wallet-pill')).toBeTruthy())

    await fireEvent.press(screen.getByTestId('wallet-pill'))
    expect(screen.queryByTestId('wallet-connect')).not.toBeNull()

    await fireEvent.press(screen.getByTestId('tab-feed'))
    expect(screen.queryByTestId('wallet-connect')).toBeNull()

    // What the payment sheet's "Get test USDC" does before it pops back to home.
    setTab('wallet')
    await waitFor(() => expect(screen.queryByTestId('wallet-connect')).not.toBeNull())
  })

  it('goes back to the feed on the system back gesture before leaving the app', async () => {
    const screen = await renderScreen(<HomeScreen />)
    await waitFor(() => expect(screen.getByTestId('tab-people')).toBeTruthy())
    await fireEvent.press(screen.getByTestId('tab-people'))
    expect(screen.queryByTestId('people-search')).not.toBeNull()

    await act(async () => {
      DeviceEventEmitter.emit('hardwareBackPress')
    })

    await waitFor(() => expect(screen.queryByTestId('feed-list')).not.toBeNull())
    expect(screen.queryByTestId('people-search')).toBeNull()
  })
})
