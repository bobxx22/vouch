import { SeekerConnectError } from '@solana-mobile/seeker-connect-react-native'
import {
  type Address,
  appendTransactionMessageInstructions,
  type Base64EncodedWireTransaction,
  compileTransaction,
  createTransactionMessage,
  getBase58Decoder,
  getBase64Decoder,
  getTransactionEncoder,
  type Instruction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Signature,
} from '@solana/kit'

import { describeChainError, TransactionExpiredError, TransactionRejectedError } from './errors'
import { rpc } from './rpc'

/**
 * From a list of instructions to a confirmed transaction, with the wallet app in the middle.
 *
 * 1. Build a v0 transaction with the wallet as fee payer and simulate it, so that a failing
 *    instruction is reported in words before the wallet is even opened.
 * 2. Hand the bytes to the wallet through Mobile Wallet Adapter. If the wallet can sign without
 *    sending, the app broadcasts the signed transaction itself and keeps re-broadcasting until
 *    it lands; otherwise the wallet signs and sends and the app only watches for it.
 * 3. Confirm by polling the signature status over HTTP. No WebSocket to drop, and the wait
 *    always ends: confirmed, failed with the program's reason, or expired.
 */

export type SendStage = 'preparing' | 'wallet' | 'confirming'

/** The part of the wallet session this helper needs (see `SeekerWalletProvider`). */
export type TransactionWallet = {
  address: Address
  /** False when the wallet only offers "sign and send". */
  canSignOnly: boolean
  signTransactions: (payloads: Uint8Array[]) => Promise<Uint8Array[]>
  signAndSendTransactions: (payloads: Uint8Array[]) => Promise<Uint8Array[]>
}

const POLL_MS = 700
const RESEND_EVERY = 4
const base58 = getBase58Decoder()
const base64 = getBase64Decoder()

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function toWire(bytes: Uint8Array): Base64EncodedWireTransaction {
  return base64.decode(bytes) as Base64EncodedWireTransaction
}

/** The wallet answered "I cannot do that" rather than "the person said no". */
function isUnsupported(error: unknown): boolean {
  return error instanceof SeekerConnectError && (error.code === 'wallet-error' || error.code === 'invalid-argument')
}

/** The fee payer's signature: the first one in the wire format (count byte, then 64 bytes each). */
function firstSignature(signed: Uint8Array): Signature {
  return base58.decode(signed.slice(1, 65)) as Signature
}

export async function buildTransaction(
  feePayer: Address,
  instructions: Instruction[],
): Promise<{ bytes: Uint8Array; lastValidBlockHeight: bigint }> {
  const { value: latestBlockhash } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
  const transaction = pipe(
    createTransactionMessage({ version: 0 }),
    (message) => setTransactionMessageFeePayer(feePayer, message),
    (message) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, message),
    (message) => appendTransactionMessageInstructions(instructions, message),
    compileTransaction,
  )
  return {
    bytes: new Uint8Array(getTransactionEncoder().encode(transaction)),
    lastValidBlockHeight: latestBlockhash.lastValidBlockHeight,
  }
}

/** Runs the unsigned transaction against current state; throws the reason in words if it fails. */
export async function simulate(bytes: Uint8Array): Promise<void> {
  const { value } = await rpc
    .simulateTransaction(toWire(bytes), { commitment: 'confirmed', encoding: 'base64', sigVerify: false })
    .send()
  if (value.err) throw new TransactionRejectedError(describeChainError(value.err, value.logs), value.logs)
}

async function confirm(
  signature: Signature,
  lastValidBlockHeight: bigint,
  rebroadcast?: () => Promise<unknown>,
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    await sleep(POLL_MS)
    let status
    try {
      ;({
        value: [status],
      } = await rpc.getSignatureStatuses([signature]).send())
    } catch {
      // A dropped request is not an answer; ask again on the next round.
      continue
    }
    if (status?.err) throw new TransactionRejectedError(describeChainError(status.err))
    if (status?.confirmationStatus === 'confirmed' || status?.confirmationStatus === 'finalized') return
    if (attempt % RESEND_EVERY === 0) {
      const height = await rpc
        .getBlockHeight({ commitment: 'confirmed' })
        .send()
        .catch(() => null)
      if (height !== null && height > lastValidBlockHeight) throw new TransactionExpiredError(signature)
      // Not seen yet: hand it to the leader again. A duplicate is ignored by the cluster.
      await rebroadcast?.().catch(() => undefined)
    }
  }
}

export async function sendWithWallet(
  wallet: TransactionWallet,
  instructions: Instruction[],
  onStage?: (stage: SendStage) => void,
): Promise<Signature> {
  onStage?.('preparing')
  const { bytes, lastValidBlockHeight } = await buildTransaction(wallet.address, instructions)
  await simulate(bytes)

  onStage?.('wallet')
  let signed: Uint8Array | undefined
  if (wallet.canSignOnly) {
    try {
      ;[signed] = await wallet.signTransactions([bytes])
    } catch (error) {
      // A wallet that turns out not to offer "sign only" still has to offer "sign and send".
      if (!isUnsupported(error)) throw error
    }
  }
  if (signed) {
    const signature = firstSignature(signed)
    const wire = toWire(signed)
    const broadcast = () =>
      rpc
        .sendTransaction(wire, {
          encoding: 'base64',
          // Re-broadcasting is done here, so that it stops as soon as the status is known.
          maxRetries: 0n,
          // Already simulated above; the node does not need to do it again.
          skipPreflight: true,
        })
        .send()
    onStage?.('confirming')
    await broadcast()
    await confirm(signature, lastValidBlockHeight, broadcast)
    return signature
  }

  const [signatureBytes] = await wallet.signAndSendTransactions([bytes])
  const signature = base58.decode(signatureBytes) as Signature
  onStage?.('confirming')
  await confirm(signature, lastValidBlockHeight)
  return signature
}
