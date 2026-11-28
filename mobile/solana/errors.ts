import { SeekerConnectError } from '@solana-mobile/seeker-connect-react-native'

/**
 * Turns whatever went wrong on the way to a confirmed transaction into one sentence a person
 * can act on. The generated client strips its messages from production bundles, so the
 * program's errors that a supporter can actually run into are spelled out here.
 */

/** Anchor custom error codes of the Vouch program (`programs/vouch/src/errors.rs`). */
const PROGRAM_ERRORS: Record<number, string> = {
  0x1774: 'Vouch is paused right now. Try again later.',
  0x1777: 'This amount is below the minimum for this post.',
  0x177d: 'Your USDC account does not match this wallet.',
  0x177f: 'This post no longer accepts money.',
  0x1780: 'This post is not in a state that accepts this action.',
  0x1781: 'You cannot support your own post or tip yourself.',
  0x178f: 'This option does not exist any more. Refresh and pick again.',
  0x1790: 'Pick an option to back first.',
  0x1792: 'The creator does not accept new options.',
  0x1797: 'The wheel is already spinning: this auction is closed.',
  0x179b: 'The amount is too large.',
}

export class TransactionRejectedError extends Error {
  constructor(
    message: string,
    readonly logs?: readonly string[] | null,
  ) {
    super(message)
    this.name = 'TransactionRejectedError'
  }
}

export class TransactionExpiredError extends Error {
  constructor(readonly signature: string) {
    super('The transaction was not confirmed before it expired. Nothing was charged; try again.')
    this.name = 'TransactionExpiredError'
  }
}

function stringify(value: unknown): string {
  try {
    return JSON.stringify(value, (_key, item: unknown) => (typeof item === 'bigint' ? item.toString() : item)) ?? ''
  } catch {
    return String(value)
  }
}

/** What a failed simulation or a failed on-chain transaction means, in words. */
export function describeChainError(err: unknown, logs?: readonly string[] | null): string {
  const text = stringify(err)
  const joined = (logs ?? []).join('\n')

  const custom = /"Custom":\s*"?(\d+)"?/.exec(text)
  if (custom) {
    const code = Number(custom[1])
    if (PROGRAM_ERRORS[code]) return PROGRAM_ERRORS[code]
    // The token program's "insufficient funds".
    if (code === 1 && /insufficient funds/i.test(joined)) return 'Not enough test USDC. Get some from the faucet first.'
    if (code === 1) return 'Not enough test USDC. Get some from the faucet first.'
    // Anchor: the account a constraint expected is not there (a profile that does not exist).
    if (code === 3012) return 'This creator has no on-chain profile yet, so they cannot receive tips.'
  }
  if (/insufficient lamports|InsufficientFundsForRent|InsufficientFundsForFee/i.test(text + joined)) {
    return 'Not enough SOL for the network fee. Get some from the faucet first.'
  }
  if (/AccountNotFound/i.test(text)) {
    return 'This wallet has no SOL on devnet yet. Get some from the faucet first.'
  }
  if (/BlockhashNotFound/i.test(text)) return 'The network was busy. Try again.'
  return 'The network rejected this transaction. Try again in a moment.'
}

/** One sentence for any error thrown while paying: wallet, network or program. */
export function describeError(error: unknown): string {
  if (error instanceof SeekerConnectError) {
    switch (error.code) {
      case 'no-wallet-found':
        return 'No Solana wallet app found. Install Phantom or Solflare and try again.'
      case 'authorization-declined':
      case 'request-declined':
      case 'cancelled':
        return 'Cancelled in the wallet. Nothing was sent.'
      case 'association-failed':
      case 'session-closed':
        return 'The wallet did not answer. Open it once, then try again.'
      case 'not-configured':
      case 'no-activity':
        return 'The app was not ready. Try again.'
      default:
        return `${error.message || 'The wallet reported an error.'} Check that the wallet is set to devnet.`
    }
  }
  if (error instanceof TransactionRejectedError || error instanceof TransactionExpiredError) return error.message
  if (error instanceof Error) {
    if (/Network request failed|timed out|aborted/i.test(error.message)) {
      return 'No connection to the network. Check the internet and try again.'
    }
    return error.message
  }
  return 'Something went wrong. Try again.'
}

/** Whether the person backed out themselves: not worth an error tone. */
export function isCancelled(error: unknown): boolean {
  return (
    error instanceof SeekerConnectError &&
    (error.code === 'authorization-declined' || error.code === 'request-declined' || error.code === 'cancelled')
  )
}
