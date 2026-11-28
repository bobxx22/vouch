import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import 'react-native-reanimated'

import { AppProviders } from '@/components/app-providers'
import { colors } from '@/constants/theme'

export default function RootLayout() {
  return (
    <AppProviders>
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
      <StatusBar style="light" />
    </AppProviders>
  )
}
