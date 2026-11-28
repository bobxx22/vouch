import type { ReactNode } from 'react'
import type { ViewProps } from 'react-native'
import { afterEach, vi } from 'vitest'

/**
 * The native boundary of the libraries the screens use. Everything above it (React Native's
 * own JavaScript, the screens, the query cache) runs for real in these tests.
 *
 * React Native is imported inside the factories, not at the top: they run when a screen first
 * asks for the module, after the test runner has taught Node to load React Native.
 */

vi.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
  NotificationFeedbackType: { Error: 'error', Success: 'success' },
  impactAsync: vi.fn(() => Promise.resolve()),
  notificationAsync: vi.fn(() => Promise.resolve()),
  selectionAsync: vi.fn(() => Promise.resolve()),
}))

vi.mock('expo-image', async () => {
  const { View } = await import('react-native')
  return {
    Image: ({ accessibilityLabel, style }: { accessibilityLabel?: string; style?: ViewProps['style'] }) => (
      <View accessibilityLabel={accessibilityLabel} style={style} testID="image" />
    ),
  }
})

vi.mock('expo-linear-gradient', async () => {
  const { View } = await import('react-native')
  return {
    LinearGradient: ({ children, style }: { children?: ReactNode; style?: ViewProps['style'] }) => (
      <View style={style}>{children}</View>
    ),
  }
})

vi.mock('expo-web-browser', () => ({ openBrowserAsync: vi.fn(() => Promise.resolve({ type: 'opened' })) }))

vi.mock('@expo/vector-icons/Feather', async () => {
  const { Text } = await import('react-native')
  return { default: ({ name }: { name: string }) => <Text>{`icon:${name}`}</Text> }
})

vi.mock('@react-native-clipboard/clipboard', () => ({ default: { setString: vi.fn() } }))

vi.mock('@solana-mobile/seeker-connect-react-native', async () => {
  const { View } = await import('react-native')
  class SeekerConnectError extends Error {
    constructor(
      readonly code: string,
      message: string,
    ) {
      super(message)
      this.name = 'SeekerConnectError'
    }
  }
  return {
    SeekerConnect: {},
    SeekerConnectButton: ({ testID }: { testID?: string }) => <View testID={testID} />,
    SeekerConnectError,
  }
})

// Unmount what a test rendered before the next one starts: a screen left mounted keeps its
// queries and timers running into the following test.
afterEach(async () => {
  const { cleanup } = await import('@testing-library/react-native')
  await cleanup()
})
