import { Image } from 'expo-image'
import { LinearGradient } from 'expo-linear-gradient'
import { useRouter } from 'expo-router'
import { StyleSheet, Text, View } from 'react-native'

import type { PostDto } from '@/api/types'
import { Avatar } from '@/components/ui/avatar'
import { KindTag } from '@/components/ui/kind-tag'
import { PressableScale } from '@/components/ui/pressable-scale'
import { Progress } from '@/components/ui/progress'
import { colors, kindColor, radius, type } from '@/constants/theme'
import {
  acceptsMoney,
  formatUsd,
  handleOf,
  nameOf,
  percentOf,
  plural,
  profileRoute,
  statusLabel,
  termsOf,
  timeLeft,
} from '@/utils/format'

/** The picture of a post, or its title set large on a glow in the colour of its kind. */
export function PostMedia({ post, rounded = true }: { post: PostDto; rounded?: boolean }) {
  const media = post.content?.media.find((item) => item.kind === 'image')
  if (media) {
    const ratio = media.width && media.height ? media.width / media.height : 4 / 3
    return (
      <Image
        accessibilityIgnoresInvertColors
        accessibilityLabel={post.title}
        contentFit="cover"
        recyclingKey={media.url}
        source={{ uri: media.url }}
        style={[styles.media, rounded ? styles.rounded : null, { aspectRatio: Math.min(1.91, Math.max(0.8, ratio)) }]}
        transition={180}
      />
    )
  }
  return (
    <View style={[styles.backdrop, rounded ? styles.rounded : null]}>
      <LinearGradient
        colors={[`${kindColor[post.kind]}59`, `${kindColor[post.kind]}14`, 'transparent']}
        end={{ x: 0.1, y: 1 }}
        start={{ x: 0.95, y: 0 }}
        style={StyleSheet.absoluteFill}
      />
      <Text numberOfLines={4} style={type.display}>
        {post.title}
      </Text>
    </View>
  )
}

/**
 * One post in the feed, read top to bottom the way a supporter decides: who asks, what for,
 * how far it got and on what terms.
 */
export function PostCard({ focused, post }: { focused: boolean; post: PostDto }) {
  const router = useRouter()
  const open = acceptsMoney(post)
  const hasPicture = Boolean(post.content?.media.some((item) => item.kind === 'image'))
  const isAuction = post.kind === 'auction'
  const percent = percentOf(post.raisedAmount, post.goalAmount)
  const leader = isAuction
    ? [...(post.auction?.options ?? [])].sort((a, b) => (BigInt(b.amount) > BigInt(a.amount) ? 1 : -1))[0]
    : undefined

  return (
    <PressableScale
      accessibilityLabel={`${post.title}, by ${nameOf(post.author)}`}
      accessibilityRole="button"
      feedback={false}
      onPress={() => router.push({ params: { address: post.address }, pathname: '/post/[address]' })}
      scaleTo={0.985}
      style={styles.card}
      testID={`post-${post.address}`}
    >
      <PressableScale
        accessibilityRole="link"
        feedback={false}
        onPress={() => router.push({ params: { handle: profileRoute(post.author) }, pathname: '/u/[handle]' })}
        style={styles.author}
      >
        <Avatar author={post.author} size={36} />
        <View style={styles.authorText}>
          <Text numberOfLines={1} style={type.title}>
            {nameOf(post.author)}
          </Text>
          <Text numberOfLines={1} style={type.small}>
            {handleOf(post.author)} · {open ? `${timeLeft(post.deadlineTs)} left` : statusLabel(post)}
          </Text>
        </View>
      </PressableScale>

      <PostMedia post={post} />

      <View style={styles.body}>
        <KindTag detail={termsOf(post)} kind={post.kind} />
        {hasPicture ? (
          <Text numberOfLines={2} style={type.displaySmall}>
            {post.title}
          </Text>
        ) : null}

        <View style={styles.money}>
          <Text style={type.stat}>{formatUsd(post.raisedAmount)}</Text>
          <Text numberOfLines={1} style={[type.small, styles.moneyCaption]}>
            {isAuction ? 'in the pot' : `of ${formatUsd(post.goalAmount)}`}
          </Text>
          {isAuction ? null : <Text style={type.statSmall}>{percent}%</Text>}
        </View>
        {isAuction ? null : <Progress active={focused} percent={percent} />}

        <Text numberOfLines={1} style={type.small}>
          {isAuction && leader && BigInt(leader.amount) > 0n
            ? `Leading: ${leader.label} · ${formatUsd(leader.amount)}`
            : plural(post.supporterCount, 'supporter')}
          {isAuction ? ` · ${plural(post.auction?.options.length ?? 0, 'option')}` : ''}
        </Text>
      </View>
    </PressableScale>
  )
}

const styles = StyleSheet.create({
  author: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  authorText: {
    flex: 1,
  },
  backdrop: {
    backgroundColor: colors.section,
    justifyContent: 'flex-end',
    minHeight: 190,
    overflow: 'hidden',
    padding: 18,
  },
  body: {
    gap: 10,
  },
  card: {
    borderBottomColor: colors.line,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 18,
  },
  media: {
    backgroundColor: colors.section,
    width: '100%',
  },
  money: {
    alignItems: 'baseline',
    flexDirection: 'row',
    gap: 8,
  },
  moneyCaption: {
    flex: 1,
  },
  rounded: {
    borderRadius: radius.tile,
  },
})
