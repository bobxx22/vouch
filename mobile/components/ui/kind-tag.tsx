import { StyleSheet, Text, View } from 'react-native'

import type { PostKindName } from '@/api/types'
import { colors, kindColor, kindLabel, type } from '@/constants/theme'

/** "● ASK · ALL OR NOTHING": the kind in its colour, then the terms in the label voice. */
export function KindTag({ detail, kind }: { detail?: string; kind: PostKindName }) {
  return (
    <View style={styles.row}>
      <View style={[styles.dot, { backgroundColor: kindColor[kind] }]} />
      <Text numberOfLines={1} style={[type.eyebrow, styles.label]}>
        <Text style={{ color: kindColor[kind] }}>{kindLabel[kind]}</Text>
        {detail ? `  ·  ${detail}` : ''}
      </Text>
    </View>
  )
}

/** A quiet label with a dot: status, network, counts. Green means state, never an action. */
export function Label({ color = colors.faint, text }: { color?: string; text: string }) {
  return (
    <View style={styles.row}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text numberOfLines={1} style={[type.eyebrow, styles.label, { color }]}>
        {text}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  dot: {
    borderRadius: 3,
    height: 6,
    width: 6,
  },
  label: {
    flexShrink: 1,
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
})
