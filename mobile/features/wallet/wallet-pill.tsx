import { StyleSheet, Text, View } from 'react-native'

import { useBalances } from '@/api/queries'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { PressableScale } from '@/components/ui/pressable-scale'
import { colors, fonts, radius } from '@/constants/theme'
import { formatUsdCompact, shortAddress } from '@/utils/format'

/** The wallet at a glance in a screen's corner: balance and address, or "Connect". */
export function WalletPill({ onPress }: { onPress: () => void }) {
  const { account } = useSeekerWallet()
  const balances = useBalances(account?.address)

  return (
    <PressableScale
      accessibilityLabel={account ? 'Wallet' : 'Connect wallet'}
      accessibilityRole="button"
      onPress={onPress}
      style={styles.pill}
      testID="wallet-pill"
    >
      {account ? (
        <>
          <Text style={styles.balance}>{balances.data ? formatUsdCompact(balances.data.usdc) : '…'}</Text>
          <View style={styles.divider} />
          <Text style={styles.address}>{shortAddress(account.address)}</Text>
        </>
      ) : (
        <Text style={styles.balance}>Connect</Text>
      )}
    </PressableScale>
  )
}

const styles = StyleSheet.create({
  address: {
    color: colors.muted,
    fontFamily: fonts.mono,
    fontSize: 12,
  },
  balance: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 14,
    letterSpacing: -0.2,
  },
  divider: {
    backgroundColor: colors.lineStrong,
    height: 14,
    width: 1,
  },
  pill: {
    alignItems: 'center',
    borderColor: colors.lineStrong,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    height: 36,
    paddingHorizontal: 14,
  },
})
