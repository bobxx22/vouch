/** The keys of the amount pad, row by row. */
export const PAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const

/** What the amount becomes after a key: at most six whole digits and two decimals. */
export function pressKey(amount: string, key: (typeof PAD_KEYS)[number]): string {
  if (key === 'back') return amount.slice(0, -1)
  if (key === '.') {
    if (amount.includes('.')) return amount
    return amount === '' ? '0.' : `${amount}.`
  }
  const [whole, decimals] = amount.split('.')
  if (decimals !== undefined) return decimals.length >= 2 ? amount : amount + key
  if (whole === '0') return key
  return whole.length >= 6 ? amount : amount + key
}
