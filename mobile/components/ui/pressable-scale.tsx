import { PropsWithChildren, useState } from 'react'
import { Animated, GestureResponderEvent, Pressable, PressableProps, StyleProp, ViewStyle } from 'react-native'

import { haptics } from '@/utils/haptics'

const AnimatedPressable = Animated.createAnimatedComponent(Pressable)

type Props = PropsWithChildren<
  Omit<PressableProps, 'children' | 'style'> & {
    /** How far the control sinks while a finger is on it. */
    scaleTo?: number
    /** Which tick the press gives; `false` for none. */
    feedback?: 'tap' | 'press' | 'select' | false
    /** A disabled control fades unless it is only a read-only row. */
    dimWhenDisabled?: boolean
    style?: StyleProp<ViewStyle>
  }
>

/**
 * The press behaviour of every tappable thing in the app: it sinks a little under the finger
 * at once, springs back on release, and ticks. The scale runs on the native thread.
 */
export function PressableScale({
  children,
  dimWhenDisabled = true,
  disabled,
  feedback = 'tap',
  onPress,
  onPressIn,
  onPressOut,
  scaleTo = 0.97,
  style,
  ...rest
}: Props) {
  const [scale] = useState(() => new Animated.Value(1))

  function to(value: number) {
    Animated.spring(scale, { bounciness: 0, speed: 40, toValue: value, useNativeDriver: true }).start()
  }

  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPress={(event: GestureResponderEvent) => {
        if (feedback) haptics[feedback]()
        onPress?.(event)
      }}
      onPressIn={(event: GestureResponderEvent) => {
        to(scaleTo)
        onPressIn?.(event)
      }}
      onPressOut={(event: GestureResponderEvent) => {
        to(1)
        onPressOut?.(event)
      }}
      style={[style, { transform: [{ scale }] }, disabled && dimWhenDisabled ? { opacity: 0.45 } : null]}
    >
      {children}
    </AnimatedPressable>
  )
}
