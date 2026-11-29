import { describe, expect, it } from 'vitest'

import { pressKey } from './amount'
import { formatSol, formatUsd, formatUsdCompact, parseUsd, percentOf, shortAddress, timeLeft } from './format'

describe('formatUsd', () => {
  it('drops the cents of whole dollars and groups thousands', () => {
    expect(formatUsd('16000000')).toBe('$16')
    expect(formatUsd(1_250_000_000n)).toBe('$1,250')
    expect(formatUsd('12500000')).toBe('$12.50')
    expect(formatUsd('50000')).toBe('$0.05')
    expect(formatUsd('0')).toBe('$0')
  })

  it('shortens large amounts for tight places', () => {
    expect(formatUsdCompact('999000000')).toBe('$999')
    expect(formatUsdCompact('1200000000')).toBe('$1.2K')
    expect(formatUsdCompact('3000000000000')).toBe('$3M')
  })
})

describe('parseUsd', () => {
  it('reads dollars with a point or a comma', () => {
    expect(parseUsd('5')).toBe(5_000_000n)
    expect(parseUsd('1.5')).toBe(1_500_000n)
    expect(parseUsd('1,25')).toBe(1_250_000n)
    expect(parseUsd('0.01')).toBe(10_000n)
  })

  it('refuses what is not a positive amount', () => {
    for (const text of ['', '0', '0.00', '1.', '.5', '1.234', 'abc', '-1']) expect(parseUsd(text)).toBeNull()
  })
})

describe('the amount pad', () => {
  it('only ever produces a valid amount', () => {
    let amount = ''
    for (const key of ['.', '5', '.', '0', '7', 'back', 'back', '2', '5', '9'] as const) amount = pressKey(amount, key)
    expect(amount).toBe('0.25')
    expect(pressKey('0', '7')).toBe('7')
    expect(pressKey('123456', '7')).toBe('123456')
    expect(parseUsd(amount)).toBe(250_000n)
  })
})

describe('small helpers', () => {
  it('formats progress, time and addresses', () => {
    expect(percentOf('16000000', '150000000')).toBe(10)
    expect(percentOf('5', '0')).toBe(0)
    expect(timeLeft(1_000_000 + 3 * 86_400 + 4 * 3_600, 1_000_000)).toBe('3d 4h')
    expect(timeLeft(1_000_000 + 90, 1_000_000)).toBe('1m')
    expect(timeLeft(999_999, 1_000_000)).toBe('ended')
    expect(shortAddress('6v8Wy9TEhfZXzdXVspXYs7bh42N7B7z9jALkz83yxKoC')).toBe('6v8W…xKoC')
    expect(formatSol(23_100_000n)).toBe('0.0231')
    expect(formatSol(1_500_000_000n)).toBe('1.5')
    expect(formatSol(0n)).toBe('0')
  })
})
