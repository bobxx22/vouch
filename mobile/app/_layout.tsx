import { DarkTheme, Stack, ThemeProvider } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import 'react-native-reanimated'

import { AppProviders } from '@/components/app-providers'
import { colors } from '@/constants/theme'

/** The navigator's own surfaces in the app's colours, so nothing light shows between screens. */
const theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.bg,
    border: colors.line,
    card: colors.bg,
    primary: colors.ink,
    text: colors.ink,
  },
}

export default function RootLayout() {
  return (
    <AppProviders>
      <ThemeProvider value={theme}>
        <Stack
          screenOptions={{
            animation: 'slide_from_right',
            contentStyle: { backgroundColor: colors.bg },
            headerShown: false,
          }}
        >
          <Stack.Screen name="index" />
          <Stack.Screen name="post/[address]" />
          <Stack.Screen name="u/[handle]" />
        </Stack>
      </ThemeProvider>
      <StatusBar style="light" />
    </AppProviders>
  )
}
