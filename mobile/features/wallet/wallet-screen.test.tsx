import Clipboard from '@react-native-clipboard/clipboard'
import { SeekerConnectError } from '@solana-mobile/seeker-connect-react-native'
import { fireEvent, waitFor } from '@testing-library/react-native'
import * as WebBrowser from 'expo-web-browser'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api, ApiError } from '@/api/client'
import type { SeekerWalletContextValue } from '@/components/seeker-wallet-provider'
import { getSendMode, setSendMode } from '@/features/wallet/send-mode'
import { WalletScreen } from '@/features/wallet/wallet-screen'
import { SUPPORTER } from '@/test/fixtures'
import { renderScreen, TEST_SIGNATURE, walletMock } from '@/test/render'

let wallet: SeekerWalletContextValue
const refetch = vi.fn(() => Promise.resolve())

vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => wallet }))
vi.mock('@/api/client', async (original) => {
  const actual = await original<typeof import('@/api/client')>()
  return { ...actual, api: { ...actual.api, faucet: vi.fn() } }
})
vi.mock('@/api/queries', async (original) => ({
  ...(await original<typeof import('@/api/queries')>()),
  useBalances: (address: string | undefined) => ({
    data: address ? { sol: 23_100_000n, usdc: 1_000_000_000n } : undefined,
    isError: false,
    refetch,
  }),
}))

describe('WalletScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setSendMode('app')
    wallet = walletMock()
  })

  it('offers to connect and says what happens when nobody is connected', async () => {
    wallet = walletMock({ connected: false })
    const screen = await renderScreen(<WalletScreen />)

    expect(screen.getByText('Wallet · devnet')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('wallet-connect'))
    await waitFor(() => expect(wallet.connect).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId('connect-error')).toBeNull()
  })

  it('shows the Seeker button on a phone with the certified wallet', async () => {
    wallet = { ...walletMock({ connected: false }), availability: 'certified' }
    const screen = await renderScreen(<WalletScreen />)
    expect(screen.getByTestId('connect-with-seeker')).toBeTruthy()
    expect(screen.queryByTestId('wallet-connect')).toBeNull()
  })

  it('puts a failed connection into words', async () => {
    wallet = walletMock({ connected: false })
    wallet.connect = vi.fn(() => Promise.reject(new SeekerConnectError('no-wallet-found', 'No wallet')))
    const screen = await renderScreen(<WalletScreen />)

    await fireEvent.press(screen.getByTestId('wallet-connect'))

    await waitFor(() => expect(screen.getByTestId('connect-error')).toBeTruthy())
    expect(screen.getByText('No Solana wallet app found. Install Phantom or Solflare and try again.')).toBeTruthy()
  })

  it('shows the address and what the wallet holds', async () => {
    const screen = await renderScreen(<WalletScreen />)

    expect(screen.getByText('Connected · devnet')).toBeTruthy()
    expect(screen.getByText('6v8Wy9TE…z83yxKoC')).toBeTruthy()
    expect(screen.getByTestId('wallet-usdc').props.children).toBe('$1,000')
    expect(screen.getByTestId('wallet-sol').props.children).toBe('0.0231')

    await fireEvent.press(screen.getByTestId('wallet-address'))
    expect(Clipboard.setString).toHaveBeenCalledWith(SUPPORTER)
  })

  it('asks the faucet for test money and links the transaction', async () => {
    vi.mocked(api.faucet).mockResolvedValue({
      signature: TEST_SIGNATURE,
      sol: '20000000',
      usdc: '1000000000',
      usdcWaitSecs: 0,
    })
    const screen = await renderScreen(<WalletScreen />)

    await fireEvent.press(screen.getByTestId('wallet-faucet'))

    await waitFor(() => expect(screen.getByTestId('faucet-result')).toBeTruthy())
    expect(api.faucet).toHaveBeenCalledWith(SUPPORTER)
    expect(screen.getByText('Sent $1,000 test USDC and 0.02 SOL')).toBeTruthy()

    await fireEvent.press(screen.getByTestId('faucet-result'))
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
      `https://explorer.solana.com/tx/${TEST_SIGNATURE}?cluster=devnet`,
      expect.anything(),
    )
  })

  it('shows the faucet’s own reason when it refuses', async () => {
    vi.mocked(api.faucet).mockRejectedValue(new ApiError(429, 'This wallet claimed recently. Try again in 7 min.'))
    const screen = await renderScreen(<WalletScreen />)

    await fireEvent.press(screen.getByTestId('wallet-faucet'))

    await waitFor(() => expect(screen.getByTestId('faucet-error')).toBeTruthy())
    expect(screen.getByText('This wallet claimed recently. Try again in 7 min.')).toBeTruthy()
  })

  it('lets the person hand the sending over to the wallet, and back', async () => {
    const screen = await renderScreen(<WalletScreen />)
    expect(screen.getByText(/Vouch sends the transaction to devnet itself/)).toBeTruthy()

    await fireEvent.press(screen.getByTestId('send-mode-wallet'))
    expect(getSendMode()).toBe('wallet')
    expect(screen.getByText(/It has to be set to devnet/)).toBeTruthy()

    await fireEvent.press(screen.getByTestId('send-mode-app'))
    expect(getSendMode()).toBe('app')
  })

  it('disconnects', async () => {
    const screen = await renderScreen(<WalletScreen />)
    await fireEvent.press(screen.getByTestId('wallet-disconnect'))
    expect(wallet.disconnect).toHaveBeenCalledTimes(1)
  })
})
