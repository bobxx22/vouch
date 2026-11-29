import { fireEvent, waitFor } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api, ApiError } from '@/api/client'
import type { SeekerWalletContextValue } from '@/components/seeker-wallet-provider'
import { ProfileScreen } from '@/features/profile/profile-screen'
import { tip } from '@/solana/actions'
import { ASK, AUCTION, NOVA, NOVA_PROFILE, SUPPORTER } from '@/test/fixtures'
import { renderScreen, walletMock } from '@/test/render'

const router = { back: vi.fn(), canGoBack: () => true, dismissAll: vi.fn(), push: vi.fn(), replace: vi.fn() }
let wallet: SeekerWalletContextValue

vi.mock('expo-router', () => ({ useRouter: () => router }))
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => wallet }))
vi.mock('@/api/client', async (original) => {
  const actual = await original<typeof import('@/api/client')>()
  return {
    ...actual,
    api: {
      ...actual.api,
      postsBy: vi.fn(),
      profile: vi.fn(),
      reportTransaction: vi.fn(() => Promise.resolve({})),
      supportOf: vi.fn(),
    },
  }
})
vi.mock('@/api/queries', async (original) => ({
  ...(await original<typeof import('@/api/queries')>()),
  useBalances: () => ({ data: { sol: 20_000_000n, usdc: 995_000_000n } }),
}))
vi.mock('@/solana/actions', async (original) => {
  const actual = await original<typeof import('@/solana/actions')>()
  return { ...actual, tip: vi.fn(actual.tip) }
})

describe('ProfileScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    wallet = walletMock()
    vi.mocked(api.profile).mockResolvedValue({ profile: NOVA_PROFILE })
    vi.mocked(api.postsBy).mockResolvedValue({
      nextCursor: null,
      posts: [AUCTION, { ...ASK, author: NOVA, creator: NOVA.wallet }],
    })
    vi.mocked(api.supportOf).mockResolvedValue({ supportTotal: '5000000' })
  })

  it('shows the creator, the record the program counted and their posts', async () => {
    const screen = await renderScreen(<ProfileScreen handle="nova" />)

    await waitFor(() => expect(screen.getByTestId('profile-name').props.children).toBe('Nova Reyes'))
    expect(screen.getByText('@nova')).toBeTruthy()
    expect(screen.getByText('$36.50')).toBeTruthy()
    // No promise judged yet: "New", not 0%.
    expect(screen.getByText('New')).toBeTruthy()
    expect(screen.getByText('twitch.tv/novareyes')).toBeTruthy()
    await waitFor(() => expect(screen.getByText('What should I play next?')).toBeTruthy())
    expect(api.postsBy).toHaveBeenCalledWith(NOVA.wallet)
    // The on-chain support total of the connected wallet for this creator.
    await waitFor(() => expect(screen.getByText('You supported @nova with $5')).toBeTruthy())
    expect(api.supportOf).toHaveBeenCalledWith(SUPPORTER, NOVA.wallet)
  })

  it('tips through the program and confirms it', async () => {
    const screen = await renderScreen(<ProfileScreen handle="nova" />)
    await waitFor(() => expect(screen.getByTestId('profile-tip')).toBeTruthy())

    await fireEvent.press(screen.getByTestId('profile-tip'))
    await waitFor(() => expect(screen.getByTestId('pay-confirm')).toBeTruthy())
    await fireEvent.press(screen.getByTestId('pay-preset-1'))
    expect(screen.getByText('Tip $1')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('pay-confirm'))

    await waitFor(() => expect(screen.getByText('Confirmed on Solana devnet')).toBeTruthy())
    expect(tip).toHaveBeenCalledWith(SUPPORTER, NOVA.wallet, 1_000_000n)
    expect(screen.getByText('tipped to @nova, straight to their wallet')).toBeTruthy()
  })

  it('opens a post from the list', async () => {
    const screen = await renderScreen(<ProfileScreen handle="nova" />)
    await waitFor(() => expect(screen.getByTestId(`profile-post-${AUCTION.address}`)).toBeTruthy())
    await fireEvent.press(screen.getByTestId(`profile-post-${AUCTION.address}`))
    expect(router.push).toHaveBeenCalledWith({ params: { address: AUCTION.address }, pathname: '/post/[address]' })
  })

  it('does not offer a tip to yourself or to a wallet without an on-chain profile', async () => {
    vi.mocked(api.profile).mockResolvedValue({ profile: { ...NOVA_PROFILE, wallet: SUPPORTER } })
    const own = await renderScreen(<ProfileScreen handle="nova" />)
    await waitFor(() => expect(own.getByText('This is you. Tips come from other wallets.')).toBeTruthy())
    expect(own.queryByTestId('profile-tip')).toBeNull()
  })

  it('explains a wallet that has no username yet', async () => {
    vi.mocked(api.profile).mockResolvedValue({
      profile: { ...NOVA_PROFILE, displayName: null, onChain: false, username: null },
    })
    const screen = await renderScreen(<ProfileScreen handle={NOVA.wallet} />)
    await waitFor(() => expect(screen.getByText('No on-chain profile yet, so tips cannot be counted.')).toBeTruthy())
    expect(screen.getByTestId('profile-name').props.children).toBe('HQgN…YeiA')
  })

  it('says so when nobody has that username', async () => {
    vi.mocked(api.profile).mockRejectedValue(new ApiError(404, 'No such profile.'))
    const screen = await renderScreen(<ProfileScreen handle="nobody" />)
    await waitFor(() => expect(screen.getByText('Nobody goes by @nobody')).toBeTruthy(), { timeout: 4000 })
  })
})
