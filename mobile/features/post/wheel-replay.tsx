import { LinearGradient } from 'expo-linear-gradient'
import { useState } from 'react'
import { Animated, Easing, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import Svg, { Circle, Path, Polygon, Text as SvgText } from 'react-native-svg'

import type { AuctionDto } from '@/api/types'
import { Label } from '@/components/ui/kind-tag'
import { PressableScale } from '@/components/ui/pressable-scale'
import { colors, fonts, gradient, radius, type } from '@/constants/theme'
import { NO_WINNER, settleElimination, settleInstant, type WheelOutcome, type WheelRound } from '@/solana/wheel'
import { haptics } from '@/utils/haptics'

/** Full turns before the wheel slows down onto its target. */
const TURNS = 4
const SPIN_MS = 2600
const PAUSE_MS = 900

function bytesOf(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return bytes
}

/**
 * What the program computed, computed again here from the same two public inputs: the amounts
 * behind each option and the VRF output stored in the auction account. `null` when there is
 * nothing to replay (not settled, or settled without randomness).
 */
export function replayOf(auction: AuctionDto): { outcome: WheelOutcome; verified: boolean } | null {
  if (auction.winnerIndex === NO_WINNER || auction.mode === 'topWins' || /^0*$/.test(auction.randomness)) return null
  const amounts = auction.options.map((option) => BigInt(option.amount))
  const randomness = bytesOf(auction.randomness)
  const outcome =
    auction.mode === 'wheelInstant' ? settleInstant(amounts, randomness) : settleElimination(amounts, randomness)
  if (outcome.rounds.length === 0) return null
  const sameOrder =
    outcome.eliminationOrder.length === auction.eliminationOrder.length &&
    outcome.eliminationOrder.every((index, position) => index === auction.eliminationOrder[position])
  return { outcome, verified: outcome.winnerIndex === auction.winnerIndex && sameOrder }
}

/** A step of the brand gradient, mixed the way the gradient itself is (sRGB). */
function sliceColor(position: number, count: number): string {
  const t = count <= 1 ? 0 : position / (count - 1)
  const from = [0x99, 0x45, 0xff]
  const to = [0x14, 0xf1, 0x95]
  const channel = (index: number) => Math.round(from[index] + (to[index] - from[index]) * t)
  return `rgb(${channel(0)}, ${channel(1)}, ${channel(2)})`
}

/** Where a round's draw landed, as a fraction of the wheel measured clockwise from the pointer. */
export function landingOf(round: WheelRound): number {
  return Number((round.target * 1_000_000n) / round.totalWeight) / 1_000_000
}

function point(center: number, length: number, fraction: number): string {
  const angle = fraction * 2 * Math.PI
  return `${(center + length * Math.sin(angle)).toFixed(2)} ${(center - length * Math.cos(angle)).toFixed(2)}`
}

function Wheel({
  dimExcept,
  round,
  size,
  slots,
}: {
  /** Once a round is decided, every slice but this option fades. */
  dimExcept: number | null
  round: WheelRound
  size: number
  /** Option index to its position among all options, which fixes its colour for every round. */
  slots: number
}) {
  const center = size / 2
  const rim = center - 4
  // Slices in option order, clockwise from the pointer, each as wide as its share of the weight.
  const slices: { candidate: WheelRound['candidates'][number]; end: number; start: number }[] = []
  let cumulative = 0n
  for (const candidate of round.candidates) {
    const start = Number((cumulative * 1_000_000n) / round.totalWeight) / 1_000_000
    cumulative += candidate.weight
    slices.push({ candidate, end: Number((cumulative * 1_000_000n) / round.totalWeight) / 1_000_000, start })
  }
  return (
    <Svg height={size} width={size}>
      {slices.map(({ candidate, end, start }) => {
        const fill = sliceColor(candidate.index, slots)
        const opacity = dimExcept === null || dimExcept === candidate.index ? 1 : 0.22
        const middle = (start + end) / 2
        const label = (
          <SvgText
            fill={colors.bg}
            fontFamily={fonts.semibold}
            fontSize={18}
            key={`label-${candidate.index}`}
            opacity={opacity}
            textAnchor="middle"
            x={point(center, rim * 0.68, middle).split(' ')[0]}
            y={Number(point(center, rim * 0.68, middle).split(' ')[1]) + 6}
          >
            {candidate.index + 1}
          </SvgText>
        )
        if (end - start >= 0.9999) {
          return [
            <Circle cx={center} cy={center} fill={fill} key={`slice-${candidate.index}`} opacity={opacity} r={rim} />,
            label,
          ]
        }
        const path = `M ${center} ${center} L ${point(center, rim, start)} A ${rim} ${rim} 0 ${end - start > 0.5 ? 1 : 0} 1 ${point(center, rim, end)} Z`
        return [
          <Path
            d={path}
            fill={fill}
            key={`slice-${candidate.index}`}
            opacity={opacity}
            stroke={colors.bg}
            strokeWidth={1.5}
          />,
          end - start > 0.05 ? label : null,
        ]
      })}
      <Circle cx={center} cy={center} fill="none" r={rim} stroke={colors.lineStrong} strokeWidth={2} />
      <Circle cx={center} cy={center} fill={colors.bg} r={rim * 0.2} stroke={colors.lineStrong} strokeWidth={1} />
    </Svg>
  )
}

/**
 * The wheel of a settled auction, replayed. Nothing here is random: every round lands where
 * `sha256(randomness || round)` put it on-chain, and the result is compared with the one the
 * program stored.
 */
export function WheelReplay({ auction, pace = 1 }: { auction: AuctionDto; pace?: number }) {
  const { width } = useWindowDimensions()
  const replay = replayOf(auction)
  const [turn] = useState(() => new Animated.Value(0))
  // Rounds already decided on screen; while spinning, the round on the wheel is `decided`.
  const [decided, setDecided] = useState(0)
  const [spinning, setSpinning] = useState(false)

  if (!replay) return null
  const { outcome, verified } = replay
  const rounds = outcome.rounds
  const elimination = auction.mode !== 'wheelInstant'
  const finished = decided >= rounds.length
  const shown = rounds[Math.min(decided, rounds.length - 1)]
  const lastPicked = decided > 0 ? rounds[decided - 1].picked : null
  const size = Math.min(width - 72, 300)
  const nameOf = (index: number) => auction.options[index]?.label ?? `Option ${index + 1}`

  async function spin() {
    if (spinning) return
    setSpinning(true)
    setDecided(0)
    haptics.press()
    for (let index = 0; index < rounds.length; index++) {
      turn.setValue(0)
      await new Promise<void>((resolve) => {
        Animated.timing(turn, {
          duration: SPIN_MS * pace,
          easing: Easing.out(Easing.cubic),
          // The pointer is at the top: the wheel turns until the draw's position is under it.
          toValue: TURNS + (1 - landingOf(rounds[index])),
          useNativeDriver: true,
        }).start(() => resolve())
      })
      const last = index === rounds.length - 1
      if (last) haptics.success()
      else haptics.tap()
      // Hold the result on the wheel before the next round redraws it without that option.
      await new Promise<void>((resolve) => setTimeout(resolve, PAUSE_MS * pace))
      setDecided(index + 1)
    }
    setSpinning(false)
  }

  const rotate = turn.interpolate({ inputRange: [0, TURNS + 1], outputRange: ['0deg', `${(TURNS + 1) * 360}deg`] })
  const status = finished
    ? `Winner: ${nameOf(outcome.winnerIndex)}`
    : spinning
      ? `Round ${decided + 1} of ${rounds.length}`
      : lastPicked !== null
        ? `${elimination ? 'Out' : 'Landed on'}: ${nameOf(lastPicked)}`
        : elimination
          ? `${rounds.length} ${rounds.length === 1 ? 'round' : 'rounds'}: each knocks one option out`
          : 'One spin: the chance of an option is its share of the pot'

  return (
    <View style={styles.block} testID="wheel-replay">
      <Text style={type.eyebrow}>The wheel, replayed from on-chain randomness</Text>

      <View style={[styles.stage, { height: size + 18, width: size }]}>
        <Animated.View style={{ transform: [{ rotate: finished ? '0deg' : rotate }] }}>
          <Wheel
            dimExcept={finished ? outcome.winnerIndex : null}
            round={shown}
            size={size}
            slots={auction.options.length}
          />
        </Animated.View>
        <Svg height={22} style={styles.pointer} width={22}>
          <Polygon fill={colors.ink} points="2,2 20,2 11,20" stroke={colors.bg} strokeWidth={1.5} />
        </Svg>
      </View>

      <Text accessibilityLiveRegion="polite" style={[type.title, styles.center]} testID="wheel-status">
        {status}
      </Text>

      <PressableScale
        accessibilityRole="button"
        disabled={spinning}
        feedback={false}
        onPress={() => void spin()}
        style={styles.spin}
        testID="wheel-spin"
      >
        <LinearGradient colors={gradient} end={{ x: 1, y: 0 }} start={{ x: 0, y: 0 }} style={StyleSheet.absoluteFill} />
        <Text style={styles.spinLabel}>{finished ? 'Replay again' : spinning ? 'Spinning…' : 'Replay the wheel'}</Text>
      </PressableScale>

      <View style={styles.legend}>
        {auction.options.map((option, index) => {
          const out = outcome.eliminationOrder.indexOf(index)
          const revealed = out !== -1 && out < decided
          const winner = finished && outcome.winnerIndex === index
          const backed = BigInt(option.amount) > 0n
          return (
            <View key={`${index}-${option.label}`} style={styles.legendRow}>
              <View
                style={[
                  styles.swatch,
                  { backgroundColor: backed ? sliceColor(index, auction.options.length) : colors.elev3 },
                ]}
              >
                <Text style={styles.swatchText}>{index + 1}</Text>
              </View>
              <Text numberOfLines={1} style={[type.body, styles.legendName, revealed ? styles.struck : null]}>
                {option.label}
              </Text>
              <Text style={[type.small, winner ? styles.winner : null]}>
                {winner ? 'Winner' : revealed ? `Out in round ${out + 1}` : backed ? '' : 'Not backed'}
              </Text>
            </View>
          )
        })}
      </View>

      {verified ? (
        <View style={styles.verified}>
          <Label color={colors.green} text="Verified on this phone" />
          <Text style={type.small}>
            Recomputed here from the VRF output stored in the auction account: the same{' '}
            {elimination ? 'knock-out order and ' : ''}winner as on-chain.
          </Text>
        </View>
      ) : (
        <View style={styles.verified}>
          <Label color={colors.danger} text="Does not match the stored result" />
          <Text style={type.small}>
            The result recomputed on this phone differs from the one in the auction account. Trust the account on Solana
            Explorer.
          </Text>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  block: {
    gap: 14,
    marginTop: 28,
  },
  center: {
    textAlign: 'center',
  },
  legend: {
    borderColor: colors.line,
    borderRadius: radius.tile,
    borderWidth: 1,
    paddingHorizontal: 12,
  },
  legendName: {
    flex: 1,
  },
  legendRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 9,
  },
  pointer: {
    alignSelf: 'center',
    position: 'absolute',
    top: 0,
  },
  spin: {
    alignItems: 'center',
    alignSelf: 'center',
    borderRadius: radius.pill,
    height: 48,
    justifyContent: 'center',
    overflow: 'hidden',
    paddingHorizontal: 28,
  },
  spinLabel: {
    color: colors.bg,
    fontFamily: fonts.semibold,
    fontSize: 16,
    letterSpacing: -0.16,
  },
  stage: {
    alignSelf: 'center',
    justifyContent: 'flex-end',
  },
  struck: {
    color: colors.faint,
    textDecorationLine: 'line-through',
  },
  swatch: {
    alignItems: 'center',
    borderRadius: 11,
    height: 22,
    justifyContent: 'center',
    width: 22,
  },
  swatchText: {
    color: colors.bg,
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  verified: {
    gap: 6,
  },
  winner: {
    color: colors.green,
    fontFamily: fonts.medium,
  },
})
