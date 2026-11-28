import { Image } from 'expo-image'
import { LinearGradient } from 'expo-linear-gradient'
import { StyleSheet, Text, View } from 'react-native'

import type { AuthorDto } from '@/api/types'
import { colors, fonts, gradient } from '@/constants/theme'

/**
 * A round avatar; the first letter of the name stands in for a missing picture. With `ring`
 * it wears the brand gradient, the way a creator with stories does on the web.
 */
export function Avatar({ author, ring, size = 40 }: { author: AuthorDto; ring?: boolean; size?: number }) {
  const letter = (author.displayName ?? author.username ?? author.wallet).trim().charAt(0).toUpperCase() || '?'
  const inner = ring ? size - 8 : size
  const picture = (
    <View style={[styles.disc, { borderRadius: inner / 2, height: inner, width: inner }]}>
      {author.avatarUrl ? (
        <Image
          accessibilityIgnoresInvertColors
          contentFit="cover"
          source={{ uri: author.avatarUrl }}
          style={StyleSheet.absoluteFill}
          transition={150}
        />
      ) : (
        <Text style={[styles.letter, { fontSize: inner * 0.42 }]}>{letter}</Text>
      )}
    </View>
  )
  if (!ring) return picture
  return (
    <LinearGradient
      colors={gradient}
      end={{ x: 1, y: 1 }}
      start={{ x: 0, y: 0 }}
      style={[styles.ring, { borderRadius: size / 2, height: size, width: size }]}
    >
      <View style={[styles.gap, { borderRadius: (size - 4) / 2, height: size - 4, width: size - 4 }]}>{picture}</View>
    </LinearGradient>
  )
}

const styles = StyleSheet.create({
  disc: {
    alignItems: 'center',
    backgroundColor: colors.elev2,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  gap: {
    alignItems: 'center',
    backgroundColor: colors.bg,
    justifyContent: 'center',
  },
  letter: {
    color: colors.muted,
    fontFamily: fonts.medium,
  },
  ring: {
    alignItems: 'center',
    justifyContent: 'center',
  },
})
