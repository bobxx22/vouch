import { useFocusEffect } from 'expo-router'
import { useCallback } from 'react'
import { BackHandler, StyleSheet, View } from 'react-native'

import { TabBar } from '@/components/ui/tab-bar'
import { colors } from '@/constants/theme'
import { FeedScreen } from '@/features/feed/feed-screen'
import { getTab, setTab, useTab } from '@/features/home/tab-store'
import { PeopleScreen } from '@/features/people/people-screen'
import { WalletScreen } from '@/features/wallet/wallet-screen'

/**
 * Home: the feed, people and the wallet behind one tab bar. The three stay mounted, so going
 * back to the feed finds it where it was left.
 */
export default function HomeScreen() {
  const tab = useTab()

  // The system back gesture returns to the feed before it leaves the app. Only while home is
  // the screen in front: a post or a profile pushed over it handles back itself.
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (getTab() === 'feed') return false
        setTab('feed')
        return true
      })
      return () => subscription.remove()
    }, []),
  )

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
