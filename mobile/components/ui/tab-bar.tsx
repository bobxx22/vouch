import Feather from '@expo/vector-icons/Feather'
import { StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { PressableScale } from '@/components/ui/pressable-scale'
import { colors, fonts } from '@/constants/theme'
import type { TabName } from '@/features/home/tab-store'

const TABS: { icon: keyof typeof Feather.glyphMap; label: string; name: TabName }[] = [
  { icon: 'home', label: 'Feed', name: 'feed' },
  { icon: 'search', label: 'People', name: 'people' },
  { icon: 'credit-card', label: 'Wallet', name: 'wallet' },
]

/** The three places of the app, at the thumb. */
export function TabBar({ onChange, tab }: { onChange: (next: TabName) => void; tab: TabName }) {
  const insets = useSafeAreaInsets()
  return (
    <View accessibilityRole="tablist" style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {TABS.map((item) => {
        const selected = item.name === tab
        return (
          <PressableScale
            accessibilityLabel={item.label}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            feedback="select"
            key={item.name}
            onPress={() => onChange(item.name)}
            scaleTo={0.92}
            style={styles.tab}
            testID={`tab-${item.name}`}
          >
            <Feather color={selected ? colors.ink : colors.faint} name={item.icon} size={22} />
            <Text style={[styles.label, selected ? styles.labelSelected : null]}>{item.label}</Text>
          </PressableScale>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.bg,
    borderTopColor: colors.line,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    paddingTop: 8,
  },
  label: {
    color: colors.faint,
    fontFamily: fonts.medium,
    fontSize: 11,
    letterSpacing: 0.1,
  },
  labelSelected: {
    color: colors.ink,
  },
  tab: {
    alignItems: 'center',
    flex: 1,
    gap: 4,
    paddingVertical: 4,
  },
})
