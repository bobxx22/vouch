import { type Address, AccountRole, generateKeyPairSigner } from '@solana/kit'
import { describe, expect, it } from 'vitest'

import { PROGRAM_ADDRESS } from './deployment'
import { contribute, tip } from './actions'
import { auctionPda, contributionPda, supporterStatsPda, vaultPda } from './pdas'

const POST = 'EcxLCYnYyPvMf4hf7zr5UZdPXc92MwE7Jf8JYeYBHiVZ' as Address
const CREATOR = '3GZTYhmJqN57rb9GfHFsmnkXPdJZynHae7xue6y4cngU' as Address

async function wallet(): Promise<Address> {
  return (await generateKeyPairSigner()).address
}

describe('contribute', () => {
  it('builds one instruction of the Vouch program with the supporter as the signer', async () => {
    const supporter = await wallet()
    const [instruction] = await contribute(supporter, { address: POST, creator: CREATOR }, 5_000_000n)

    expect(instruction.programAddress).toBe(PROGRAM_ADDRESS)
    const accounts = instruction.accounts ?? []
    expect(accounts[0]).toMatchObject({ address: supporter, role: AccountRole.WRITABLE_SIGNER })
    const addresses = accounts.map((account) => account.address)
    expect(addresses).toContain(await vaultPda(POST))
    expect(addresses).toContain(await contributionPda(POST, supporter))
    expect(addresses).toContain(await supporterStatsPda(CREATOR, supporter))
    // An ask has no auction account: the slot carries the program's own address instead.
    expect(addresses).not.toContain(await auctionPda(POST))
  })

  it('passes the auction account and the option when one is backed', async () => {
    const supporter = await wallet()
    const [instruction] = await contribute(supporter, { address: POST, creator: CREATOR }, 1_000_000n, { index: 2 })
    expect((instruction.accounts ?? []).map((account) => account.address)).toContain(await auctionPda(POST))
  })

  it('never asks a second wallet to sign', async () => {
    const supporter = await wallet()
    const [instruction] = await contribute(supporter, { address: POST, creator: CREATOR }, 1_000_000n)
    const signers = (instruction.accounts ?? []).filter(
      (account) => account.role === AccountRole.WRITABLE_SIGNER || account.role === AccountRole.READONLY_SIGNER,
    )
    expect(signers.map((account) => account.address)).toEqual([supporter])
  })
})

describe('tip', () => {
  it("creates the creator's token account if needed, then tips through the program", async () => {
    const supporter = await wallet()
    const instructions = await tip(supporter, CREATOR, 2_500_000n)
    expect(instructions).toHaveLength(2)
    expect(instructions[1].programAddress).toBe(PROGRAM_ADDRESS)
    expect((instructions[1].accounts ?? []).map((account) => account.address)).toContain(
      await supporterStatsPda(CREATOR, supporter),
    )
  })
})
