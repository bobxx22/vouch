import { fireEvent, waitFor } from '@testing-library/react-native'
import { describe, expect, it } from 'vitest'

import type { AuctionDto } from '@/api/types'
import { landingOf, replayOf, WheelReplay } from '@/features/post/wheel-replay'
import { renderScreen } from '@/test/render'

/**
 * Three wheels that were settled on devnet by the live VRF oracle (read from the auction
 * accounts on 28 Nov 2026). The replay must reach the result the program stored.
 */
const base = { allowViewerOptions: false, minContribution: '1000000', newOptionMin: '5000000' }

const SNACK: AuctionDto = {
  ...base,
  eliminationOrder: [1, 2],
  mode: 'wheelElimination',
  options: [
    { amount: '6000000', backers: 1, label: 'Spicy ramen' },
    { amount: '9000000', backers: 1, label: 'Pickled lemons' },
    { amount: '4000000', backers: 1, label: 'Durian candy' },
    { amount: '0', backers: 0, label: 'Wasabi peas' },
  ],
  randomness: '398b223a66960f8e722b8e73e24203b20eb46bba65deb4fbb7fbd53beeae1025',
  settledTs: 1795868005,
  winnerIndex: 0,
}

const STACK: AuctionDto = {
  ...base,
  eliminationOrder: [2, 0],
  mode: 'wheelElimination',
  options: [
    { amount: '7000000', backers: 1, label: 'Rust' },
    { amount: '3000000', backers: 1, label: 'TypeScript' },
    { amount: '1000000', backers: 1, label: 'Move' },
  ],
  randomness: 'a7c02b2de155bd9e2ea85b9561016727cd77f2e6138b7f401cc3c669fca76e2e',
  settledTs: 1795718319,
  winnerIndex: 1,
}

const HAIR: AuctionDto = {
  ...base,
  eliminationOrder: [],
  mode: 'wheelInstant',
  options: [
    { amount: '30000000', backers: 1, label: 'Solana purple' },
    { amount: '10000000', backers: 1, label: 'Mint green' },
    { amount: '20000000', backers: 1, label: 'Bleach blonde' },
  ],
  randomness: 'ebc8227369d784f7d3821d1a2d8678a6cf64685d197b956e5a0942e27cf82cd4',
  settledTs: 1795682950,
  winnerIndex: 2,
}

describe('replayOf', () => {
  it.each([
    ['an elimination wheel with an unbacked option', SNACK, 2],
    ['an elimination wheel', STACK, 2],
    ['a single spin', HAIR, 1],
  ])('reaches the result stored on-chain for %s', (_name, auction, rounds) => {
    const replay = replayOf(auction)
    expect(replay?.verified).toBe(true)
    expect(replay?.outcome.winnerIndex).toBe(auction.winnerIndex)
    expect(replay?.outcome.rounds).toHaveLength(rounds)
  })

  it('lands every round inside the slice of the option it picked', () => {
    for (const auction of [SNACK, STACK, HAIR]) {
      for (const round of replayOf(auction)!.outcome.rounds) {
        const landing = landingOf(round)
        let start = 0n
        for (const candidate of round.candidates) {
          const from = Number((start * 1_000_000n) / round.totalWeight) / 1_000_000
          start += candidate.weight
          const to = Number((start * 1_000_000n) / round.totalWeight) / 1_000_000
          if (candidate.index === round.picked) {
            expect(landing).toBeGreaterThanOrEqual(from)
            expect(landing).toBeLessThanOrEqual(to)
          }
        }
      }
    }
  })

  it('has nothing to replay before the wheel stops, or when no wheel was used', () => {
    expect(replayOf({ ...SNACK, eliminationOrder: [], randomness: '0'.repeat(64), winnerIndex: 255 })).toBeNull()
    expect(replayOf({ ...SNACK, mode: 'topWins', randomness: '0'.repeat(64) })).toBeNull()
  })

  it('notices a result that the stored randomness does not produce', () => {
    expect(replayOf({ ...SNACK, winnerIndex: 2 })?.verified).toBe(false)
    expect(replayOf({ ...STACK, eliminationOrder: [0, 2] })?.verified).toBe(false)
  })
})

describe('WheelReplay', () => {
  it('plays the rounds in order and ends on the stored winner', async () => {
    const screen = await renderScreen(<WheelReplay auction={SNACK} pace={0} />)

    expect(screen.getByTestId('wheel-status').props.children).toBe('2 rounds: each knocks one option out')
    expect(screen.getByText('Verified on this phone')).toBeTruthy()
    expect(screen.getByText('Not backed')).toBeTruthy()

    await fireEvent.press(screen.getByTestId('wheel-spin'))

    await waitFor(() => expect(screen.getByTestId('wheel-status').props.children).toBe('Winner: Spicy ramen'), {
      timeout: 4000,
    })
    expect(screen.getByText('Out in round 1')).toBeTruthy()
    expect(screen.getByText('Out in round 2')).toBeTruthy()
    expect(screen.getByText('Winner')).toBeTruthy()
    expect(screen.getByText('Replay again')).toBeTruthy()
  })

  it('renders nothing for an auction that has not been settled', async () => {
    const screen = await renderScreen(
      <WheelReplay auction={{ ...HAIR, randomness: '0'.repeat(64), winnerIndex: 255 }} />,
    )
    expect(screen.queryByTestId('wheel-replay')).toBeNull()
  })

  it('says so when the stored result does not match', async () => {
    const screen = await renderScreen(<WheelReplay auction={{ ...HAIR, winnerIndex: 0 }} pace={0} />)
    expect(screen.getByText('Does not match the stored result')).toBeTruthy()
  })
})
