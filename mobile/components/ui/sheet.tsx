import { PropsWithChildren, useEffect, useRef, useState } from 'react'
import {
  Animated,
  BackHandler,
  Dimensions,
  Easing,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { colors, radius } from '@/constants/theme'

const SCREEN_HEIGHT = Dimensions.get('window').height
/** A drag past this distance, or a flick faster than this, closes the sheet. */
const CLOSE_DISTANCE = 120
const CLOSE_VELOCITY = 0.9

function settle(offset: Animated.Value) {
  Animated.spring(offset, { bounciness: 4, speed: 18, toValue: 0, useNativeDriver: true }).start()
}

/**
 * A bottom sheet that follows the finger. It slides up over a scrim; dragging the handle moves
 * it 1:1, letting go past the threshold or with a flick closes it, and otherwise it springs
 * back. The system back button and a tap on the scrim close it too.
 *
 * It is drawn inside the screen (render it last in the screen's root view), not in a separate
 * window: the wallet library shows its own cards in the same window, and they must stay on top.
 */
export function Sheet({
  children,
  locked,
  onClose,
  visible,
}: PropsWithChildren<{
  /** While a payment is with the wallet or confirming, the sheet stays put. */
  locked?: boolean
  onClose: () => void
  visible: boolean
}>) {
  const insets = useSafeAreaInsets()
  const [offset] = useState(() => new Animated.Value(SCREEN_HEIGHT))
  // Stays mounted while it slides out; unmounted once the animation has finished.
  const [mounted, setMounted] = useState(visible)
  if (visible && !mounted) setMounted(true)

  // The drag and back handlers are created once; they read the latest props through this.
  const latest = useRef({ locked: Boolean(locked), onClose })
  useEffect(() => {
    latest.current = { locked: Boolean(locked), onClose }
  }, [locked, onClose])

  useEffect(() => {
    if (visible) {
      Animated.spring(offset, { bounciness: 2, speed: 16, toValue: 0, useNativeDriver: true }).start()
      return
    }
    Animated.timing(offset, {
      duration: 220,
      easing: Easing.in(Easing.cubic),
      toValue: SCREEN_HEIGHT,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setMounted(false)
    })
  }, [offset, visible])

  // While it is open, the back button closes the sheet instead of leaving the screen.
  useEffect(() => {
    if (!visible) return
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!latest.current.locked) latest.current.onClose()
      return true
    })
    return () => subscription.remove()
  }, [visible])

  // The ref is read when a finger lifts, never while rendering.
  // eslint-disable-next-line react-hooks/refs
  const [responder] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_event, gesture) => gesture.dy > 6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
      onPanResponderMove: (_event, gesture) => {
        offset.setValue(Math.max(0, gesture.dy))
      },
      onPanResponderRelease: (_event, gesture) => {
        const flung = gesture.dy > CLOSE_DISTANCE || gesture.vy > CLOSE_VELOCITY
        if (flung && !latest.current.locked) latest.current.onClose()
        else settle(offset)
      },
      onPanResponderTerminate: () => settle(offset),
      onStartShouldSetPanResponder: () => true,
    }),
  )

  const scrim = offset.interpolate({
    extrapolate: 'clamp',
    inputRange: [0, SCREEN_HEIGHT * 0.6],
    outputRange: [1, 0],
  })

  if (!mounted) return null

  return (
    <View style={[StyleSheet.absoluteFill, styles.root]}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: scrim }]}>
        <Pressable
          accessibilityLabel="Close"
          onPress={() => {
            if (!locked) onClose()
          }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Animated.View
        style={[styles.panel, { paddingBottom: Math.max(insets.bottom, 16) + 8, transform: [{ translateY: offset }] }]}
      >
        <View {...responder.panHandlers} style={styles.grabArea}>
          <View style={styles.handle} />
        </View>
        {/* On a short screen the content scrolls instead of leaving the screen. */}
        <ScrollView
          bounces={false}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          style={{ maxHeight: SCREEN_HEIGHT - insets.top - 96 }}
        >
          {children}
        </ScrollView>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  grabArea: {
    alignItems: 'center',
    paddingBottom: 14,
    paddingTop: 10,
  },
  handle: {
    backgroundColor: colors.elev3,
    borderRadius: 2,
    height: 4,
    width: 40,
  },
  panel: {
    backgroundColor: colors.elev,
    borderColor: colors.line,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 20,
  },
  root: {
    justifyContent: 'flex-end',
    zIndex: 10,
  },
  scrim: {
    backgroundColor: colors.scrim,
  },
})
