import { StyleSheet, TextStyle } from 'react-native'

/**
 * The visual language of Vouch on a phone: the tokens of the web app (docs/design-system.md),
 * as plain values. Black stage, hairlines, one white pill per screen, mono uppercase labels,
 * numbers as the loudest thing on a screen, the purple-to-green gradient only on money progress.
 */
export const colors = {
  bg: '#000000',
  section: '#0a0a0c',
  elev: '#131318',
  elev2: '#1b1b22',
  elev3: '#26262f',
  line: 'rgba(236, 228, 253, 0.12)',
  lineStrong: 'rgba(236, 228, 253, 0.20)',
  ink: '#ffffff',
  muted: '#ababba',
  faint: '#85858f',
  purple: '#9945ff',
  purpleSoft: '#c4a1ff',
  green: '#14f195',
  magenta: '#dc1fff',
  danger: '#ff5c7a',
  warning: '#ffc24b',
  scrim: 'rgba(0, 0, 0, 0.72)',
} as const

/** The brand gradient, left to right. */
export const gradient = [colors.purple, colors.green] as const

export const kindColor = {
  ask: colors.purple,
  promise: colors.green,
  auction: colors.magenta,
} as const

export const kindLabel = {
  ask: 'Ask',
  promise: 'Promise',
  auction: 'Auction',
} as const

/** Font files embedded by the expo-font config plugin (see app.json). */
export const fonts = {
  light: 'Geist_300Light',
  regular: 'Geist_400Regular',
  medium: 'Geist_500Medium',
  semibold: 'Geist_600SemiBold',
  mono: 'GeistMono_400Regular',
  monoMedium: 'GeistMono_500Medium',
} as const

export const radius = {
  tag: 4,
  field: 8,
  tile: 12,
  card: 16,
  pill: 999,
} as const

export const space = {
  screen: 16,
} as const

function display(size: number, lineHeight = Math.round(size * 1.08)): TextStyle {
  return { color: colors.ink, fontFamily: fonts.medium, fontSize: size, letterSpacing: -size * 0.03, lineHeight }
}

function stat(size: number): TextStyle {
  return {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: size,
    fontVariant: ['tabular-nums'],
    letterSpacing: -size * 0.04,
    lineHeight: Math.round(size * 1.04),
  }
}

export const type = StyleSheet.create({
  body: { color: colors.ink, fontFamily: fonts.regular, fontSize: 15, letterSpacing: -0.08, lineHeight: 22 },
  bodyMuted: { color: colors.muted, fontFamily: fonts.regular, fontSize: 15, letterSpacing: -0.08, lineHeight: 22 },
  button: { color: colors.bg, fontFamily: fonts.medium, fontSize: 16, letterSpacing: -0.16 },
  display: display(28),
  displayLarge: display(36),
  displaySmall: display(20, 25),
  eyebrow: {
    color: colors.faint,
    fontFamily: fonts.monoMedium,
    fontSize: 11,
    letterSpacing: 1.1,
    lineHeight: 14,
    textTransform: 'uppercase',
  },
  small: { color: colors.muted, fontFamily: fonts.regular, fontSize: 13, letterSpacing: -0.06, lineHeight: 18 },
  stat: stat(32),
  statHero: stat(56),
  statLarge: stat(44),
  statSmall: stat(22),
  title: { color: colors.ink, fontFamily: fonts.medium, fontSize: 17, letterSpacing: -0.34, lineHeight: 22 },
})
