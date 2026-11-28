import Feather from '@expo/vector-icons/Feather'
import { StyleSheet, Text, View } from 'react-native'

import { PressableScale } from '@/components/ui/pressable-scale'
import { colors, fonts } from '@/constants/theme'
import { PAD_KEYS, pressKey } from '@/utils/amount'

/**
 * The app's own number pad. Money is typed on it instead of the system keyboard: nothing
 * slides over the sheet, every key ticks, and the amount can only ever be a valid one.
 */
export function AmountPad({ onChange, value }: { onChange: (next: string) => void; value: string }) {
  return (
    <View style={styles.grid}>
      {PAD_KEYS.map((key) => (
        <PressableScale
          accessibilityLabel={key === 'back' ? 'Delete' : key === '.' ? 'Decimal point' : key}
          accessibilityRole="keyboardkey"
          feedback="select"
          key={key}
          onPress={() => onChange(pressKey(value, key))}
          scaleTo={0.9}
          style={styles.key}
        >
          {key === 'back' ? (
            <Feather color={colors.muted} name="delete" size={22} />
          ) : (
            <Text style={styles.digit}>{key}</Text>
          )}
        </PressableScale>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  digit: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 26,
    letterSpacing: -0.5,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  key: {
    alignItems: 'center',
    height: 54,
    justifyContent: 'center',
    width: '33.333%',
  },
})
