import { fireEvent, waitFor } from '@testing-library/react-native'
import * as WebBrowser from 'expo-web-browser'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/api/client'
import type { SeekerWalletContextValue } from '@/components/seeker-wallet-provider'
import { PostScreen } from '@/features/post/post-screen'
import { contribute } from '@/solana/actions'
import { TransactionRejectedError } from '@/solana/errors'
import { ASK, AUCTION, SAM, SUPPORTER } from '@/test/fixtures'
import { renderScreen, TEST_SIGNATURE, walletMock } from '@/test/render'

const router = { back: vi.fn(), canGoBack: () => true, dismissAll: vi.fn(), push: vi.fn(), replace: vi.fn() }
let wallet: SeekerWalletContextValue

vi.mock('expo-router', () => ({ useRouter: () => router }))
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => wallet }))
vi.mock('@/api/client', async (original) => {
  const actual = await original<typeof import('@/api/client')>()
  return {
    ...actual,
    api: { ...actual.api, post: vi.fn(), reportTransaction: vi.fn(() => Promise.resolve({})), supporters: vi.fn() },
  }
})
vi.mock('@/api/queries', async (original) => ({
  ...(await original<typeof import('@/api/queries')>()),
  useBalances: () => ({ data: { sol: 20_000_000n, usdc: 995_000_000n } }),
}))
vi.mock('@/solana/actions', async (original) => {
  const actual = await original<typeof import('@/solana/actions')>()
  return { ...actual, contribute: vi.fn(actual.contribute) }
})

describe('PostScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    wallet = walletMock()
    vi.mocked(api.post).mockResolvedValue({ contribution: null, post: ASK })
    vi.mocked(api.supporters).mockResolvedValue({
      supporters: [{ amount: '10000000', author: SAM, wallet: SAM.wallet }],
    })
  })

  it('shows what the post is for, how far it got and the rule of its escrow', async () => {
    const screen = await renderScreen(<PostScreen address={ASK.address} />)

    await waitFor(() => expect(screen.getByText('A second monitor for streaming code')).toBeTruthy())
    expect(screen.getByTestId('post-raised').props.children).toBe('$16')
    expect(screen.getByText('10%')).toBeTruthy()
    expect(screen.getByText('raised of $150')).toBeTruthy()
    expect(screen.getByText(/@sam can claim it at any time/)).toBeTruthy()
    expect(api.post).toHaveBeenCalledWith(ASK.address, SUPPORTER)
    await waitFor(() => expect(screen.getByText('$10')).toBeTruthy())
  })

  it('takes a contribution from the amount to the confirmed transaction', async () => {
    const screen = await renderScreen(<PostScreen address={ASK.address} />)
    await waitFor(() => expect(screen.getByTestId('post-support')).toBeTruthy())

    await fireEvent.press(screen.getByTestId('post-support'))
    await waitFor(() => expect(screen.getByTestId('pay-confirm')).toBeTruthy())
    expect(screen.getByText('$995 test USDC in your wallet')).toBeTruthy()
    expect(screen.getByText('Support with $5')).toBeTruthy()

    // A preset, then the pad: delete it and type 2.5.
    await fireEvent.press(screen.getByTestId('pay-preset-25'))
    expect(screen.getByText('Support with $25')).toBeTruthy()
    await fireEvent.press(screen.getByLabelText('Delete'))
    await fireEvent.press(screen.getByLabelText('Delete'))
    expect(screen.getByText('Enter an amount')).toBeTruthy()
    await fireEvent.press(screen.getByLabelText('2'))
    await fireEvent.press(screen.getByLabelText('Decimal point'))
    await fireEvent.press(screen.getByLabelText('5'))
    expect(screen.getByText('Support with $2.50')).toBeTruthy()

    await fireEvent.press(screen.getByTestId('pay-confirm'))

    await waitFor(() => expect(screen.getByText('Confirmed on Solana devnet')).toBeTruthy())
    expect(wallet.sendTransaction).toHaveBeenCalledTimes(1)
    // The program's instruction was built for the connected wallet, this post and this amount.
    expect(contribute).toHaveBeenCalledWith(
      SUPPORTER,
      { address: ASK.address, creator: ASK.creator },
      2_500_000n,
      undefined,
    )
    expect(screen.getByText('$2.50')).toBeTruthy()
    expect(screen.getByText("in the escrow of @sam's ask")).toBeTruthy()
    expect(api.reportTransaction).toHaveBeenCalledWith(TEST_SIGNATURE)

    await fireEvent.press(screen.getByTestId('pay-explorer'))
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
      `https://explorer.solana.com/tx/${TEST_SIGNATURE}?cluster=devnet`,
      expect.anything(),
    )

    await fireEvent.press(screen.getByTestId('pay-done'))
    await waitFor(() => expect(screen.queryByText('Confirmed on Solana devnet')).toBeNull())
  })

  it('puts a refusal into words and leads to the faucet', async () => {
    wallet.sendTransaction = vi.fn(() =>
      Promise.reject(new TransactionRejectedError('Not enough test USDC. Get some from the faucet first.')),
    )
    const screen = await renderScreen(<PostScreen address={ASK.address} />)
    await waitFor(() => expect(screen.getByTestId('post-support')).toBeTruthy())
    await fireEvent.press(screen.getByTestId('post-support'))
    await waitFor(() => expect(screen.getByTestId('pay-confirm')).toBeTruthy())

    await fireEvent.press(screen.getByTestId('pay-confirm'))

    await waitFor(() => expect(screen.getByTestId('pay-error')).toBeTruthy())
    expect(screen.getByText('Not enough test USDC. Get some from the faucet first.')).toBeTruthy()
    // The amount is still there to try again.
    expect(screen.getByText('Support with $5')).toBeTruthy()

    await fireEvent.press(screen.getByTestId('pay-faucet'))
    expect(router.dismissAll).toHaveBeenCalled()
  })

  it('refuses an amount under the minimum of an auction and backs the option picked', async () => {
    vi.mocked(api.post).mockResolvedValue({ contribution: null, post: AUCTION })
    const screen = await renderScreen(<PostScreen address={AUCTION.address} />)

    // The leading option is the default.
    await waitFor(() => expect(screen.getByText('Back “Outer Wilds”')).toBeTruthy())
    expect(screen.getByText('75% of the pot · 2 backers')).toBeTruthy()

    await fireEvent.press(screen.getByTestId('option-0'))
    expect(screen.getByText('Back “Hollow Knight”')).toBeTruthy()

    await fireEvent.press(screen.getByTestId('post-support'))
    await waitFor(() => expect(screen.getByTestId('pay-confirm')).toBeTruthy())
    expect(screen.getByText('Back · Hollow Knight')).toBeTruthy()

    // 0.5 is under this auction's minimum of $1.
    await fireEvent.press(screen.getByLabelText('Delete'))
    await fireEvent.press(screen.getByLabelText('Decimal point'))
    await fireEvent.press(screen.getByLabelText('5'))
    expect(screen.getByText('The minimum is $1.')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('pay-confirm'))
    expect(wallet.sendTransaction).not.toHaveBeenCalled()

    await fireEvent.press(screen.getByTestId('pay-preset-10'))
    await fireEvent.press(screen.getByTestId('pay-confirm'))
    await waitFor(() => expect(screen.getByText('Confirmed on Solana devnet')).toBeTruthy())
    expect(contribute).toHaveBeenCalledWith(
      SUPPORTER,
      { address: AUCTION.address, creator: AUCTION.creator },
      10_000_000n,
      { index: 0 },
    )
  })

  it('does not offer to pay into a closed post or into your own', async () => {
    vi.mocked(api.post).mockResolvedValue({ contribution: null, post: { ...ASK, status: 'paid' } })
    const closed = await renderScreen(<PostScreen address={ASK.address} />)
    await waitFor(() => expect(closed.getByText('This post no longer accepts money.')).toBeTruthy())
    expect(closed.queryByTestId('post-support')).toBeNull()
  })

  it('tells the creator why there is no button', async () => {
    vi.mocked(api.post).mockResolvedValue({ contribution: null, post: { ...ASK, creator: SUPPORTER } })
    const screen = await renderScreen(<PostScreen address={ASK.address} />)
    await waitFor(() => expect(screen.getByText('This is your post: supporters fund it, you cannot.')).toBeTruthy())
  })

  it('shows what the connected wallet already put in', async () => {
    vi.mocked(api.post).mockImplementation(async (_address, viewer) => ({
      contribution: viewer ? { amount: '7000000', approved: false } : null,
      post: ASK,
    }))
    const screen = await renderScreen(<PostScreen address={ASK.address} />)
    await waitFor(() => expect(screen.getByText('You put in')).toBeTruthy())
    expect(screen.getByText('$7')).toBeTruthy()
  })

  it('opens the wallet from the sheet when nobody is connected', async () => {
    wallet = walletMock({ connected: false })
    const screen = await renderScreen(<PostScreen address={ASK.address} />)
    await waitFor(() => expect(screen.getByTestId('post-support')).toBeTruthy())
    // The post is asked for once, without a viewer.
    expect(api.post).toHaveBeenCalledTimes(1)
    expect(api.post).toHaveBeenCalledWith(ASK.address)

    await fireEvent.press(screen.getByTestId('post-support'))
    await waitFor(() => expect(screen.getByText('Your wallet opens when you confirm')).toBeTruthy())
    await fireEvent.press(screen.getByTestId('pay-confirm'))
    await waitFor(() => expect(wallet.sendTransaction).toHaveBeenCalledTimes(1))
  })

  it('says so when the post cannot be loaded', async () => {
    vi.mocked(api.post).mockRejectedValue(new Error('This post does not exist on-chain.'))
    const screen = await renderScreen(<PostScreen address={ASK.address} />)
    await waitFor(() => expect(screen.getByText('This post did not load')).toBeTruthy(), { timeout: 4000 })
    expect(screen.getByText('This post does not exist on-chain.')).toBeTruthy()
  })
})
