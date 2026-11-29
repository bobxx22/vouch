import { LinearGradient } from 'expo-linear-gradient'
import { useEffect, useState } from 'react'
import { Animated, Easing, StyleSheet, View } from 'react-native'

import { colors, gradient } from '@/constants/theme'

const TRACK = colors.elev2

/**
 * Funding progress. The fill grows from the left when it appears or changes, and ends in a
 * slanted cut: the one place besides the mark where the brand's parallelogram shows. Only the
 * bar in focus wears the gradient; the others are a quiet grey, so a screen never has more than
 * one loud thing.
 */
export function Progress({
  active = true,
  percent,
  height = 6,
}: {
  active?: boolean
  percent: number
  height?: number
}) {
  const target = Math.max(0, Math.min(100, percent))
  const [value] = useState(() => new Animated.Value(0))

  useEffect(() => {
    Animated.timing(value, {
      duration: 520,
      easing: Easing.out(Easing.cubic),
      toValue: target,
      // Width is a layout property; the bar is 6px high, so the cost is nothing.
      useNativeDriver: false,
    }).start()
  }, [target, value])

  const width = value.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] })

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ max: 100, min: 0, now: Math.round(target) }}
      style={[styles.track, { borderRadius: height / 2, height }]}
    >
      <Animated.View style={[styles.fill, { width }]}>
        {active ? (
          <LinearGradient
            colors={gradient}
            end={{ x: 1, y: 0 }}
            start={{ x: 0, y: 0 }}
            style={StyleSheet.absoluteFill}
          />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.quiet]} />
        )}
        {target > 2 && target < 100 ? (
          <View style={[styles.cut, { height: height * 2.4, width: height * 1.4 }]} />
        ) : null}
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  cut: {
    backgroundColor: TRACK,
    position: 'absolute',
    right: -4,
    top: -4,
    transform: [{ rotate: '24deg' }],
  },
  fill: {
    bottom: 0,
    left: 0,
    overflow: 'hidden',
    position: 'absolute',
    top: 0,
  },
  quiet: {
    backgroundColor: colors.faint,
  },
  track: {
    backgroundColor: TRACK,
    overflow: 'hidden',
    width: '100%',
  },
})
