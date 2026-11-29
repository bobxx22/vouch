import type { Address } from '@solana/kit'
import { describe, expect, it } from 'vitest'

import { api } from '@/api/client'
import { USDC_MINT } from '@/solana/deployment'
import { rpc } from '@/solana/rpc'

import { contribute, tip } from './actions'
import { TransactionRejectedError } from './errors'
import { buildTransaction, simulate } from './send'

/**
 * Checks against the deployed program on devnet: the transactions the phone builds are run
 * through `simulateTransaction` (signature checks off), so nothing is sent and no state changes.
 *
 *   VOUCH_LIVE=<a devnet wallet that holds SOL and test USDC> npm test
 *
 * Without the variable the suite is skipped: unit tests must not depend on the network.
 */
const SUPPORTER = process.env.VOUCH_LIVE as Address | undefined

describe.skipIf(!SUPPORTER)('against devnet', () => {
  it('the wallet holds what a payment needs', async () => {
    const [sol, tokens] = await Promise.all([
      rpc.getBalance(SUPPORTER!).send(),
      rpc.getTokenAccountsByOwner(SUPPORTER!, { mint: USDC_MINT }, { encoding: 'jsonParsed' }).send(),
    ])
    expect(sol.value).toBeGreaterThan(5_000_000n)
    expect(tokens.value.length).toBeGreaterThan(0)
  })

  it('a contribution to every open kind of post simulates without an error', async () => {
    const { posts } = await api.feed({})
    const targets = (['ask', 'promise', 'auction'] as const)
      .map((kind) => posts.find((post) => post.kind === kind && post.creator !== SUPPORTER))
      .filter((post) => post !== undefined)
    expect(targets.length).toBeGreaterThan(0)

    for (const post of targets) {
      const instructions = await contribute(
        SUPPORTER!,
        { address: post.address as Address, creator: post.creator as Address },
        1_000_000n,
        post.kind === 'auction' ? { index: 0 } : undefined,
      )
      const { bytes } = await buildTransaction(SUPPORTER!, instructions)
      // Under the 1232-byte limit of one transaction.
      expect(bytes.length).toBeLessThan(1232)
      await simulate(bytes)
    }
  }, 60_000)

  it('a tip simulates without an error', async () => {
    const { profile } = await api.profile('nova')
    const { bytes } = await buildTransaction(SUPPORTER!, await tip(SUPPORTER!, profile.wallet as Address, 1_000_000n))
    await simulate(bytes)
  }, 60_000)

  it('a program error comes back as a sentence', async () => {
    const { posts } = await api.feed({ kind: 'ask' })
    const post = posts[0]
    // The creator backing their own post is refused by the program.
    const instructions = await contribute(
      post.creator as Address,
      { address: post.address as Address, creator: post.creator as Address },
      1_000_000n,
    )
    const { bytes } = await buildTransaction(post.creator as Address, instructions)
    await expect(simulate(bytes)).rejects.toBeInstanceOf(TransactionRejectedError)
    await expect(simulate(bytes)).rejects.toThrow(/your own post|USDC|SOL/)
  }, 60_000)
})
