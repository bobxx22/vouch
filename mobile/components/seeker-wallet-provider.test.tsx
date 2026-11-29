import { SeekerConnect, type StoredAuthorization } from '@solana-mobile/seeker-connect-react-native'
import { fireEvent, waitFor } from '@testing-library/react-native'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SeekerWalletProvider, useSeekerWallet } from '@/components/seeker-wallet-provider'
import { AppConfig } from '@/constants/app-config'
import { setSendMode } from '@/features/wallet/send-mode'
import { sendWithWallet } from '@/solana/send'
import { SUPPORTER } from '@/test/fixtures'
import { renderScreen } from '@/test/render'

vi.mock('@solana-mobile/seeker-connect-react-native', () => ({
  SeekerConnect: {
    configure: vi.fn(() => Promise.resolve()),
    connect: vi.fn(),
    disconnect: vi.fn(() => Promise.resolve()),
    restore: vi.fn(),
    signAndSendTransactions: vi.fn(),
    signTransactions: vi.fn(),
    walletAvailability: vi.fn(() => Promise.resolve('other')),
  },
  SeekerConnectError: class extends Error {},
}))
vi.mock('@/solana/send', () => ({ sendWithWallet: vi.fn(() => Promise.resolve('signature')) }))

function authorization(features: string[]): StoredAuthorization {
  return {
    accounts: [{ address: SUPPORTER, label: 'Main', publicKey: new Uint8Array(32) }],
    authToken: 'token',
    capabilities: { features, supportedTransactionVersions: ['legacy', 0], supportsSignAndSendTransactions: true },
    chain: 'solana:devnet',
  }
}

/** A screen that uses everything the provider offers. */
function Probe() {
  const { account, availability, connect, disconnect, restoring, sendTransaction } = useSeekerWallet()
  const [sent, setSent] = useState('')
  return (
    <View>
      <Text testID="state">{restoring ? 'restoring' : account ? `connected ${account.address}` : 'disconnected'}</Text>
      <Text testID="availability">{availability ?? 'unknown'}</Text>
      <Text testID="sent">{sent}</Text>
      <Pressable onPress={() => void connect()} testID="connect" />
      <Pressable onPress={() => void disconnect()} testID="disconnect" />
      <Pressable
        onPress={() => void sendTransaction(() => Promise.resolve([])).then((signature) => setSent(signature))}
        testID="send"
      />
    </View>
  )
}

function renderProbe() {
  return renderScreen(
    <SeekerWalletProvider cluster={AppConfig.cluster} identity={AppConfig.identity}>
      <Probe />
    </SeekerWalletProvider>,
  )
}

describe('SeekerWalletProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setSendMode('app')
    vi.mocked(SeekerConnect.restore).mockResolvedValue(null)
    vi.mocked(SeekerConnect.connect).mockResolvedValue(authorization(['solana:signTransactions']))
  })

  it('asks for devnet under the name of the app and starts disconnected', async () => {
    const screen = await renderProbe()

    await waitFor(() => expect(screen.getByTestId('state').props.children).toBe('disconnected'))
    expect(SeekerConnect.configure).toHaveBeenCalledWith({
      associationTimeoutMs: 60_000,
      chain: 'solana:devnet',
      identity: expect.objectContaining({ name: 'Vouch', uri: AppConfig.apiUrl }),
    })
    await waitFor(() => expect(screen.getByTestId('availability').props.children).toBe('other'))
  })

  it('restores an authorization kept from the last session without opening the wallet', async () => {
    vi.mocked(SeekerConnect.restore).mockResolvedValue(authorization([]))
    const screen = await renderProbe()

    await waitFor(() => expect(screen.getByTestId('state').props.children).toBe(`connected ${SUPPORTER}`))
    expect(SeekerConnect.connect).not.toHaveBeenCalled()
  })

  it('ignores an authorization that was given for another cluster', async () => {
    vi.mocked(SeekerConnect.restore).mockResolvedValue({ ...authorization([]), chain: 'solana:mainnet' })
    const screen = await renderProbe()
    await waitFor(() => expect(screen.getByTestId('state').props.children).toBe('disconnected'))
  })

  it('connects and disconnects', async () => {
    const screen = await renderProbe()
    await waitFor(() => expect(screen.getByTestId('state').props.children).toBe('disconnected'))

    await fireEvent.press(screen.getByTestId('connect'))
    await waitFor(() => expect(screen.getByTestId('state').props.children).toBe(`connected ${SUPPORTER}`))

    await fireEvent.press(screen.getByTestId('disconnect'))
    await waitFor(() => expect(screen.getByTestId('state').props.children).toBe('disconnected'))
    expect(SeekerConnect.disconnect).toHaveBeenCalledTimes(1)
  })

  it('connects first when a payment starts without a wallet, then sends with that wallet', async () => {
    const screen = await renderProbe()
    await waitFor(() => expect(screen.getByTestId('state').props.children).toBe('disconnected'))

    await fireEvent.press(screen.getByTestId('send'))

    await waitFor(() => expect(screen.getByTestId('sent').props.children).toBe('signature'))
    expect(SeekerConnect.connect).toHaveBeenCalledTimes(1)
    expect(sendWithWallet).toHaveBeenCalledWith(
      expect.objectContaining({ address: SUPPORTER, canSignOnly: true }),
      [],
      undefined,
    )
    await waitFor(() => expect(screen.getByTestId('state').props.children).toBe(`connected ${SUPPORTER}`))
  })

  it('lets the wallet send when the person chose that, even if it could sign only', async () => {
    vi.mocked(SeekerConnect.restore).mockResolvedValue(authorization(['solana:signTransactions']))
    setSendMode('wallet')
    const screen = await renderProbe()
    await waitFor(() => expect(screen.getByTestId('state').props.children).toBe(`connected ${SUPPORTER}`))

    await fireEvent.press(screen.getByTestId('send'))

    await waitFor(() => expect(sendWithWallet).toHaveBeenCalledTimes(1))
    expect(vi.mocked(sendWithWallet).mock.calls[0][0].canSignOnly).toBe(false)
  })

  it('uses sign-and-send for a wallet that lists its features without sign-only', async () => {
    vi.mocked(SeekerConnect.restore).mockResolvedValue(authorization(['solana:signAndSendTransactions']))
    const screen = await renderProbe()
    await waitFor(() => expect(screen.getByTestId('state').props.children).toBe(`connected ${SUPPORTER}`))

    await fireEvent.press(screen.getByTestId('send'))

    await waitFor(() => expect(sendWithWallet).toHaveBeenCalledTimes(1))
    expect(vi.mocked(sendWithWallet).mock.calls[0][0].canSignOnly).toBe(false)
    expect(SeekerConnect.connect).not.toHaveBeenCalled()
  })
})
