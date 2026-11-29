import { SeekerConnectError } from '@solana-mobile/seeker-connect-react-native'
import { type Address, getBase58Decoder, getBase64Encoder } from '@solana/kit'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { contribute } from './actions'
import { TransactionExpiredError, TransactionRejectedError } from './errors'
import { sendWithWallet, type TransactionWallet } from './send'

/** A fake cluster: every method answers what the test put into `chain`. */
const chain = vi.hoisted(() => ({
  blockHeight: 100n,
  sent: [] as string[],
  simulation: { err: null as unknown, logs: [] as string[] },
  status: { confirmationStatus: 'confirmed', err: null } as { confirmationStatus: string; err: unknown } | null,
}))

vi.mock('./rpc', () => {
  const answer = <T>(value: () => T) => ({ send: () => Promise.resolve(value()) })
  return {
    rpc: {
      getBlockHeight: () => answer(() => chain.blockHeight),
      getLatestBlockhash: () =>
        answer(() => ({
          value: { blockhash: '4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi', lastValidBlockHeight: 150n },
        })),
      getSignatureStatuses: () => answer(() => ({ value: [chain.status] })),
      sendTransaction: (wire: string) =>
        answer(() => {
          chain.sent.push(wire)
          return 'signature'
        }),
      simulateTransaction: () => answer(() => ({ value: chain.simulation })),
    },
  }
})

const SUPPORTER = '6v8Wy9TEhfZXzdXVspXYs7bh42N7B7z9jALkz83yxKoC' as Address
const POST = {
  address: 'EcxLCYnYyPvMf4hf7zr5UZdPXc92MwE7Jf8JYeYBHiVZ',
  creator: '3GZTYhmJqN57rb9GfHFsmnkXPdJZynHae7xue6y4cngU',
} as {
  address: Address
  creator: Address
}
const SIGNATURE = Uint8Array.from({ length: 64 }, (_, index) => index + 1)

/** What a wallet does to a transaction: fills the fee payer's signature slot. */
function sign(payload: Uint8Array): Uint8Array {
  const signed = payload.slice()
  signed.set(SIGNATURE, 1)
  return signed
}

function wallet(overrides: Partial<TransactionWallet> = {}): TransactionWallet {
  return {
    address: SUPPORTER,
    canSignOnly: true,
    signAndSendTransactions: vi.fn(() => Promise.resolve([SIGNATURE])),
    signTransactions: vi.fn((payloads: Uint8Array[]) => Promise.resolve(payloads.map(sign))),
    ...overrides,
  }
}

describe('sendWithWallet', () => {
  beforeEach(() => {
    chain.blockHeight = 100n
    chain.sent = []
    chain.simulation = { err: null, logs: [] }
    chain.status = { confirmationStatus: 'confirmed', err: null }
  })

  it('has the wallet sign, broadcasts the signed bytes itself and waits for the confirmation', async () => {
    const stages: string[] = []
    const signer = wallet()
    const instructions = await contribute(SUPPORTER, POST, 5_000_000n)

    const signature = await sendWithWallet(signer, instructions, (stage) => stages.push(stage))

    expect(stages).toEqual(['preparing', 'wallet', 'confirming'])
    expect(signature).toBe(getBase58Decoder().decode(SIGNATURE))
    expect(signer.signTransactions).toHaveBeenCalledTimes(1)
    expect(signer.signAndSendTransactions).not.toHaveBeenCalled()

    // What reached the cluster is exactly what the wallet returned.
    const payload = vi.mocked(signer.signTransactions).mock.calls[0][0][0]
    expect(chain.sent).toHaveLength(1)
    expect(new Uint8Array(getBase64Encoder().encode(chain.sent[0]))).toEqual(sign(payload))
    // One signature slot (the wallet's), empty until the wallet fills it; a v0 message after it.
    expect(payload[0]).toBe(1)
    expect(payload.slice(1, 65).every((byte) => byte === 0)).toBe(true)
    expect(payload[65]).toBe(0x80)
  })

  it('reports a failing simulation in words and never opens the wallet', async () => {
    chain.simulation = { err: { InstructionError: [0, { Custom: 0x1781 }] }, logs: [] }
    const signer = wallet()

    const attempt = sendWithWallet(signer, await contribute(SUPPORTER, POST, 5_000_000n))

    await expect(attempt).rejects.toBeInstanceOf(TransactionRejectedError)
    await expect(attempt).rejects.toThrow('You cannot support your own post or tip yourself.')
    expect(signer.signTransactions).not.toHaveBeenCalled()
    expect(chain.sent).toHaveLength(0)
  })

  it('lets the wallet sign and send when it cannot sign only', async () => {
    const signer = wallet({ canSignOnly: false })
    const signature = await sendWithWallet(signer, await contribute(SUPPORTER, POST, 5_000_000n))

    expect(signature).toBe(getBase58Decoder().decode(SIGNATURE))
    expect(signer.signTransactions).not.toHaveBeenCalled()
    expect(signer.signAndSendTransactions).toHaveBeenCalledTimes(1)
    expect(chain.sent).toHaveLength(0)
  })

  it('falls back to sign-and-send when the wallet turns out not to offer sign-only', async () => {
    const signer = wallet({
      signTransactions: vi.fn(() => Promise.reject(new SeekerConnectError('wallet-error', 'Method not found'))),
    })
    const signature = await sendWithWallet(signer, await contribute(SUPPORTER, POST, 5_000_000n))

    expect(signature).toBe(getBase58Decoder().decode(SIGNATURE))
    expect(signer.signAndSendTransactions).toHaveBeenCalledTimes(1)
  })

  it('does not ask twice when the person declines in the wallet', async () => {
    const declined = new SeekerConnectError('request-declined', 'Declined')
    const signer = wallet({ signTransactions: vi.fn(() => Promise.reject(declined)) })

    await expect(sendWithWallet(signer, await contribute(SUPPORTER, POST, 5_000_000n))).rejects.toBe(declined)
    expect(signer.signAndSendTransactions).not.toHaveBeenCalled()
  })

  it('turns an on-chain failure into the program’s reason', async () => {
    chain.status = { confirmationStatus: 'confirmed', err: { InstructionError: [0, { Custom: 0x177f }] } }
    const attempt = sendWithWallet(wallet(), await contribute(SUPPORTER, POST, 5_000_000n))
    await expect(attempt).rejects.toThrow('This post no longer accepts money.')
  })

  it('gives up when the blockhash expires, re-sending until then', async () => {
    chain.status = null
    chain.blockHeight = 151n
    const attempt = sendWithWallet(wallet(), await contribute(SUPPORTER, POST, 5_000_000n))
    await expect(attempt).rejects.toBeInstanceOf(TransactionExpiredError)
    // Sent once; the expiry check comes before the next re-send.
    expect(chain.sent).toHaveLength(1)
  }, 15_000)
})
