import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { TabBar, TabName } from '@/components/ui/tab-bar'
import { colors } from '@/constants/theme'
import { FeedScreen } from '@/features/feed/feed-screen'
import { PeopleScreen } from '@/features/people/people-screen'
import { WalletScreen } from '@/features/wallet/wallet-screen'

function isTab(value: unknown): value is TabName {
  return value === 'feed' || value === 'people' || value === 'wallet'
}

/**
 * Home: the feed, people and the wallet behind one tab bar. The three stay mounted, so going
 * back to the feed finds it where it was left.
 */
export default function HomeScreen() {
  const params = useLocalSearchParams<{ tab?: string }>()
  const router = useRouter()
  const [tab, setTab] = useState<TabName>('feed')

  // Other screens send people here with `?tab=wallet` (for the faucet): apply it when it
  // arrives, then clear it so that the same request works a second time.
  const [seenParam, setSeenParam] = useState<string | undefined>(undefined)
  if (params.tab !== seenParam) {
    setSeenParam(params.tab)
    if (isTab(params.tab)) setTab(params.tab)
  }
  useEffect(() => {
    if (params.tab) router.setParams({ tab: undefined })
  }, [params.tab, router])

  return (
    <View style={styles.root}>
      <View style={styles.panes}>
        <View style={[StyleSheet.absoluteFill, tab === 'feed' ? null : styles.hidden]}>
          <FeedScreen onOpenWallet={() => setTab('wallet')} />
        </View>
        <View style={[StyleSheet.absoluteFill, tab === 'people' ? null : styles.hidden]}>
          <PeopleScreen />
        </View>
        <View style={[StyleSheet.absoluteFill, tab === 'wallet' ? null : styles.hidden]}>
          <WalletScreen />
        </View>
      </View>
      <TabBar onChange={setTab} tab={tab} />
    </View>
  )
}

const styles = StyleSheet.create({
  hidden: {
    display: 'none',
  },
  panes: {
    flex: 1,
  },
  root: {
    backgroundColor: colors.bg,
    flex: 1,
  },
})
