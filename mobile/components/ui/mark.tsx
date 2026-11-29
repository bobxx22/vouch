import Svg, { Defs, LinearGradient, Polygon, Stop } from 'react-native-svg'

import { colors } from '@/constants/theme'

/** The Vouch mark: a "V" of two parallelograms, one in the brand gradient, one white. */
export function Mark({ size = 24 }: { size?: number }) {
  return (
    <Svg accessibilityLabel="Vouch" height={size} viewBox="0 0 288 250" width={(size * 288) / 250}>
      <Defs>
        <LinearGradient id="vouch" x1="0" x2="1" y1="0" y2="1">
          <Stop offset="0" stopColor={colors.purple} />
          <Stop offset="1" stopColor={colors.green} />
        </LinearGradient>
      </Defs>
      <Polygon fill="url(#vouch)" points="0,0 77,0 145,250 68,250" />
      <Polygon fill={colors.ink} points="211,0 288,0 220,250 143,250" />
    </Svg>
  )
}
