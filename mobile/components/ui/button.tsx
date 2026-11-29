import { ReactNode } from 'react'
import { ActivityIndicator, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native'

import { PressableScale } from '@/components/ui/pressable-scale'
import { colors, fonts, radius } from '@/constants/theme'

type Variant = 'primary' | 'secondary' | 'ghost'

/**
 * Actions are pills. One white primary per screen; the next most important action is an
 * outline; everything else is plain text.
 */
export function Button({
  disabled,
  icon,
  loading,
  onPress,
  size = 'large',
  style,
  testID,
  title,
  variant = 'primary',
}: {
  disabled?: boolean
  icon?: ReactNode
  loading?: boolean
  onPress?: () => void
  size?: 'large' | 'small'
  style?: StyleProp<ViewStyle>
  testID?: string
  title: string
  variant?: Variant
}) {
  const ink = variant === 'primary' ? colors.bg : variant === 'secondary' ? colors.ink : colors.muted
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ busy: loading, disabled: disabled || loading }}
      disabled={disabled || loading}
      feedback={variant === 'primary' ? 'press' : 'tap'}
      onPress={onPress}
      style={[styles.base, size === 'small' ? styles.small : styles.large, styles[variant], style]}
      testID={testID}
    >
      {loading ? (
        <ActivityIndicator color={ink} size="small" />
      ) : (
        <View style={styles.row}>
          {icon}
          <Text numberOfLines={1} style={[styles.label, size === 'small' ? styles.labelSmall : null, { color: ink }]}>
            {title}
          </Text>
        </View>
      )}
    </PressableScale>
  )
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    borderRadius: radius.pill,
    justifyContent: 'center',
  },
  ghost: {
    backgroundColor: 'transparent',
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: 16,
    letterSpacing: -0.16,
  },
  labelSmall: {
    fontSize: 14,
  },
  large: {
    height: 52,
    paddingHorizontal: 24,
  },
  primary: {
    backgroundColor: colors.ink,
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  secondary: {
    backgroundColor: 'transparent',
    borderColor: colors.lineStrong,
    borderWidth: 1,
  },
  small: {
    height: 36,
    paddingHorizontal: 16,
  },
})
