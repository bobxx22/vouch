import Feather from '@expo/vector-icons/Feather'
import { useRouter } from 'expo-router'
import { ReactNode, useEffect, useState } from 'react'
import { Animated, Easing, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native'

import { Button } from '@/components/ui/button'
import { PressableScale } from '@/components/ui/pressable-scale'
import { colors, radius, type } from '@/constants/theme'

/** A grey block that breathes while its content loads. */
export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  const [pulse] = useState(() => new Animated.Value(0.5))
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { duration: 700, easing: Easing.inOut(Easing.quad), toValue: 1, useNativeDriver: true }),
        Animated.timing(pulse, {
          duration: 700,
          easing: Easing.inOut(Easing.quad),
          toValue: 0.5,
          useNativeDriver: true,
        }),
      ]),
    )
    loop.start()
    return () => loop.stop()
  }, [pulse])
  return <Animated.View style={[styles.skeleton, style, { opacity: pulse }]} />
}

/** Something could not be loaded: what happened, and a way to try again. */
export function Notice({
  action,
  body,
  onAction,
  title,
}: {
  action?: string
  body?: string
  onAction?: () => void
  title: string
}) {
  return (
    <View style={styles.notice}>
      <Text style={[type.title, styles.center]}>{title}</Text>
      {body ? <Text style={[type.bodyMuted, styles.center]}>{body}</Text> : null}
      {action && onAction ? <Button onPress={onAction} size="small" title={action} variant="secondary" /> : null}
    </View>
  )
}

/** The round button at the top of a pushed screen. */
export function IconButton({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Feather.glyphMap
  label: string
  onPress: () => void
}) {
  return (
    <PressableScale
      accessibilityLabel={label}
      accessibilityRole="button"
      hitSlop={8}
      onPress={onPress}
      style={styles.icon}
    >
      <Feather color={colors.ink} name={icon} size={20} />
    </PressableScale>
  )
}

export function BackButton() {
  const router = useRouter()
  return (
    <IconButton
      icon="chevron-left"
      label="Back"
      onPress={() => {
        if (router.canGoBack()) router.back()
        else router.replace('/')
      }}
    />
  )
}

/** Figures side by side, divided by hairlines: numbers are the loudest thing on a screen. */
export function StatGrid({ children }: { children: ReactNode }) {
  return <View style={styles.grid}>{children}</View>
}

export function StatCell({ caption, onPress, value }: { caption: string; onPress?: () => void; value: string }) {
  const content = (
    <>
      <Text adjustsFontSizeToFit numberOfLines={1} style={type.statSmall}>
        {value}
      </Text>
      <Text numberOfLines={1} style={type.eyebrow}>
        {caption}
      </Text>
    </>
  )
  if (!onPress) return <View style={styles.cell}>{content}</View>
  return (
    <PressableScale onPress={onPress} style={styles.cell}>
      {content}
    </PressableScale>
  )
}

const styles = StyleSheet.create({
  cell: {
    backgroundColor: colors.bg,
    flexBasis: '48%',
    flexGrow: 1,
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  center: {
    textAlign: 'center',
  },
  grid: {
    backgroundColor: colors.line,
    borderColor: colors.line,
    borderRadius: radius.tile,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  icon: {
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    borderColor: colors.lineStrong,
    borderRadius: 20,
    borderWidth: 1,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  notice: {
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 32,
    paddingVertical: 48,
  },
  skeleton: {
    backgroundColor: colors.elev,
    borderRadius: radius.field,
  },
})
