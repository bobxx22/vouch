import type { AuthorDto, PostDto } from '@/api/types'

/**
 * Formatting of money, time and names. Amounts are base units of USDC (6 decimals) as bigint
 * or decimal string; nothing here goes through floating point.
 */

const UNIT = 1_000_000n

function group(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/** `$1,250`, `$12.50`, `$0.05`. Whole dollars drop the cents. */
export function formatUsd(base: bigint | string): string {
  const value = BigInt(base)
  const negative = value < 0n
  const absolute = negative ? -value : value
  const whole = group((absolute / UNIT).toString())
  const cents = (absolute % UNIT) / 10_000n
  const text = cents === 0n ? `$${whole}` : `$${whole}.${cents.toString().padStart(2, '0')}`
  return negative ? `-${text}` : text
}

/** `$1.2K`, `$3.4M` for tight places; exact below a thousand dollars. */
export function formatUsdCompact(base: bigint | string): string {
  const value = BigInt(base)
  const dollars = value / UNIT
  if (dollars < 1_000n) return formatUsd(value)
  const units: [bigint, string][] = [
    [1_000_000_000n, 'B'],
    [1_000_000n, 'M'],
    [1_000n, 'K'],
  ]
  for (const [size, suffix] of units) {
    if (dollars >= size) {
      const tenths = (dollars * 10n) / size
      const text = tenths % 10n === 0n ? (tenths / 10n).toString() : `${tenths / 10n}.${tenths % 10n}`
      return `$${text}${suffix}`
    }
  }
  return formatUsd(value)
}

/** Lamports as SOL with up to four decimals: `0.0231`, `1.5`, `0`. */
export function formatSol(lamports: bigint): string {
  const whole = lamports / 1_000_000_000n
  const fraction = ((lamports % 1_000_000_000n) / 100_000n).toString().padStart(4, '0').replace(/0+$/, '')
  return fraction ? `${group(whole.toString())}.${fraction}` : group(whole.toString())
}

/**
 * What someone typed into an amount field, as base units. Accepts a decimal comma (the only
 * separator some keypads have). `null` when it is not a positive amount with at most two decimals.
 */
export function parseUsd(input: string): bigint | null {
  const text = input.trim().replace(',', '.')
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(text)
  if (!match) return null
  const value = BigInt(match[1]) * UNIT + BigInt((match[2] ?? '').padEnd(2, '0')) * 10_000n
  return value > 0n ? value : null
}

/** Funding progress in whole percent, capped at 100 for the bar (the label may exceed it). */
export function percentOf(raised: string, goal: string): number {
  const goalValue = BigInt(goal)
  if (goalValue === 0n) return 0
  return Number((BigInt(raised) * 100n) / goalValue)
}

/** `3d 4h`, `5h 12m`, `8m`, or `ended`. */
export function timeLeft(deadlineTs: number, nowSeconds = Date.now() / 1000): string {
  const seconds = Math.floor(deadlineTs - nowSeconds)
  if (seconds <= 0) return 'ended'
  const days = Math.floor(seconds / 86_400)
  const hours = Math.floor((seconds % 86_400) / 3_600)
  const minutes = Math.floor((seconds % 3_600) / 60)
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${minutes}m`
  return `${Math.max(minutes, 1)}m`
}

/** "2 minutes", "1 hour", "3 days": a time window in words, rounded down to its largest unit. */
export function formatWindow(seconds: number): string {
  const units: [number, string][] = [
    [86_400, 'day'],
    [3_600, 'hour'],
    [60, 'minute'],
  ]
  for (const [size, name] of units) {
    if (seconds >= size) {
      const count = Math.floor(seconds / size)
      return `${count} ${name}${count === 1 ? '' : 's'}`
    }
  }
  return `${Math.max(Math.floor(seconds), 0)} seconds`
}

export function shortAddress(address: string, edge = 4): string {
  return address.length <= edge * 2 + 1 ? address : `${address.slice(0, edge)}…${address.slice(-edge)}`
}

/** `@nova`, or the shortened wallet for someone without a username. */
export function handleOf(author: Pick<AuthorDto, 'username' | 'wallet'>): string {
  return author.username ? `@${author.username}` : shortAddress(author.wallet)
}

export function nameOf(author: AuthorDto): string {
  return author.displayName?.trim() || handleOf(author)
}

/** What to open for an author: the username when there is one, the wallet otherwise. */
export function profileRoute(author: Pick<AuthorDto, 'username' | 'wallet'>): string {
  return author.username ?? author.wallet
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`
}

/** Whether a contribution would be accepted right now (`acceptsContributions` of the web app). */
export function acceptsMoney(post: Pick<PostDto, 'status' | 'deadlineTs'>, nowSeconds = Date.now() / 1000): boolean {
  return post.status === 'active' && nowSeconds < post.deadlineTs
}

const STATUS_LABEL: Record<PostDto['status'], string> = {
  active: 'Open',
  cancelled: 'Cancelled',
  delivering: 'Delivering',
  disputed: 'Disputed',
  failed: 'Refunding',
  inReview: 'In review',
  paid: 'Paid out',
  spinning: 'Wheel spinning',
  succeeded: 'Succeeded',
}

export function statusLabel(post: Pick<PostDto, 'status' | 'deadlineTs'>): string {
  if (post.status === 'active' && !acceptsMoney(post)) return 'Closed'
  return STATUS_LABEL[post.status]
}

/** The terms a supporter should see next to the money, shortest first. */
export function termsOf(post: PostDto): string {
  switch (post.kind) {
    case 'ask':
      return post.fundingMode === 'allOrNothing' ? 'All or nothing' : 'Keep what you raise'
    case 'promise':
      return `${formatUsdCompact(post.bondAmount)} bond at stake`
    case 'auction':
      switch (post.auction?.mode) {
        case 'wheelInstant':
          return 'Single spin'
        case 'topWins':
          return 'Top option wins'
        default:
          return 'Elimination wheel'
      }
  }
}

/**
 * One or two sentences that tell a supporter exactly what happens to their money: the same
 * words as the web app and the Blinks (`app/src/lib/shared/rules.ts`).
 */
export function escrowRule(post: PostDto): string {
  const creator = handleOf(post.author)
  switch (post.kind) {
    case 'ask':
      return post.fundingMode === 'allOrNothing'
        ? `Your USDC is locked in escrow. If the goal of ${formatUsd(post.goalAmount)} is not reached by the deadline, you take all of it back yourself.`
        : `Your USDC goes into the post's escrow and ${creator} can claim it at any time. This kind of ask does not refund.`
    case 'promise':
      return `Your USDC stays in escrow until ${creator} proves the work and supporters accept it. Supporters get ${formatWindow(post.reviewSecs)} to dispute the proof; if nobody does, it counts as accepted. If the promise breaks, you get all of it back plus a share of the ${formatUsd(post.bondAmount)} bond.`
    case 'auction':
      return `This is a paid vote, not a bet: your USDC adds weight to the option you pick, and all of it goes to ${creator} when the wheel stops. Backers win nothing. If the auction is cancelled you get a refund.`
  }
}
