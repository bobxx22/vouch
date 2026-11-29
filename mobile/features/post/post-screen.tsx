import Feather from '@expo/vector-icons/Feather'
import type { Address } from '@solana/kit'
import { LinearGradient } from 'expo-linear-gradient'
import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { RefreshControl, ScrollView, Share, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { api } from '@/api/client'
import { keys } from '@/api/queries'
import type { PostDto } from '@/api/types'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { KindTag, Label } from '@/components/ui/kind-tag'
import { PressableScale } from '@/components/ui/pressable-scale'
import { Progress } from '@/components/ui/progress'
import { BackButton, IconButton, Notice, Skeleton, StatCell, StatGrid } from '@/components/ui/states'
import { AppConfig } from '@/constants/app-config'
import { colors, fonts, kindLabel, radius, type } from '@/constants/theme'
import { PostMedia } from '@/features/feed/post-card'
import { setTab } from '@/features/home/tab-store'
import { PaySheet } from '@/features/pay/pay-sheet'
import { WheelReplay } from '@/features/post/wheel-replay'
import { contribute } from '@/solana/actions'
import {
  acceptsMoney,
  escrowRule,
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
import { haptics } from '@/utils/haptics'
import { openExplorerAddress } from '@/utils/links'

const NO_WINNER = 255

/** Options of an auction: what each one has, and which one the next contribution backs. */
function Options({
  onSelect,
  open,
  post,
  selected,
}: {
  onSelect: (index: number) => void
  open: boolean
  post: PostDto
  selected: number
}) {
  const auction = post.auction
  if (!auction) return null
  const total = auction.options.reduce((sum, option) => sum + BigInt(option.amount), 0n)
  const settled = auction.winnerIndex !== NO_WINNER

  return (
    <View style={styles.block}>
      <Text style={type.eyebrow}>{settled ? 'Result' : open ? 'Pick an option to back' : 'Options'}</Text>
      <View style={styles.options}>
        {auction.options.map((option, index) => {
          const share = total > 0n ? Number((BigInt(option.amount) * 100n) / total) : 0
          const winner = settled && auction.winnerIndex === index
          const chosen = open && selected === index
          return (
            <PressableScale
              accessibilityRole="radio"
              accessibilityState={{ checked: chosen }}
              dimWhenDisabled={false}
              disabled={!open}
              feedback="select"
              key={`${index}-${option.label}`}
              onPress={() => onSelect(index)}
              scaleTo={0.985}
              style={[styles.option, chosen || winner ? styles.optionChosen : null]}
              testID={`option-${index}`}
            >
              <View style={styles.optionHead}>
                {open ? <View style={[styles.radio, chosen ? styles.radioOn : null]} /> : null}
                <Text numberOfLines={2} style={[type.title, styles.optionLabel]}>
                  {option.label}
                </Text>
                <Text style={type.statSmall}>{formatUsd(option.amount)}</Text>
              </View>
              <Progress active={false} height={4} percent={share} />
              <Text style={type.small}>
                {winner ? 'Winner · ' : ''}
                {share}% of the pot · {plural(option.backers, 'backer')}
              </Text>
            </PressableScale>
          )
        })}
      </View>
      {settled && auction.mode !== 'topWins' ? (
        <Text style={styles.mono}>
          VRF output {auction.randomness.slice(0, 16)}…{auction.randomness.slice(-8)}
        </Text>
      ) : null}
    </View>
  )
}

/**
 * One post: what it is for, how far it got, on what terms, and the way to put money into its
 * escrow: the program's `supporter_contribute`, signed by the wallet app.
 */
export function PostScreen({ address }: { address: string }) {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { account } = useSeekerWallet()
  const [paying, setPaying] = useState(false)
  const [option, setOption] = useState<number | null>(null)
  const [pulled, setPulled] = useState(false)

  // The post itself does not depend on who is looking. Keeping the viewer out of this key
  // matters: a wallet that connects in the middle of a payment must not blank the screen (and
  // with it the payment sheet) while the same post is fetched again under another key.
  const query = useQuery({
    queryFn: () => api.post(address),
    queryKey: keys.post(address, undefined),
    refetchInterval: 20_000,
  })
  // What the connected wallet already has in this post, read from its contribution account.
  const viewer = account?.address
  const own = useQuery({
    enabled: Boolean(viewer),
    queryFn: () => api.post(address, viewer),
    queryKey: keys.post(address, viewer),
  })
  const supporters = useQuery({
    queryFn: () => api.supporters(address),
    queryKey: keys.supporters(address),
  })

  const post = query.data?.post

  if (!post) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
        <View style={styles.topBar}>
          <BackButton />
        </View>
        {query.isError ? (
          <Notice
            action="Try again"
            body={query.error instanceof Error ? query.error.message : undefined}
            onAction={() => void query.refetch()}
            title="This post did not load"
          />
        ) : (
          <View style={styles.loading}>
            <Skeleton style={styles.loadingMedia} />
            <Skeleton style={styles.loadingTitle} />
            <Skeleton style={styles.loadingFigure} />
          </View>
        )}
      </View>
    )
  }

  const open = acceptsMoney(post)
  const isCreator = account?.address === post.creator
  const isAuction = post.kind === 'auction'
  const percent = percentOf(post.raisedAmount, post.goalAmount)
  const options = post.auction?.options ?? []
  // Until someone picks, the leading option is the one a tap on the button backs.
  const leading = options.reduce(
    (best, item, index) => (BigInt(item.amount) > BigInt(options[best].amount) ? index : best),
    0,
  )
  const selected = option ?? leading
  const mine = viewer ? own.data?.contribution : null
  const minimum = isAuction && post.auction ? BigInt(post.auction.minContribution) : undefined
  const list = supporters.data?.supporters ?? []

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 132 + insets.bottom }}
        refreshControl={
          <RefreshControl
            colors={[colors.purple, colors.green]}
            onRefresh={() => {
              setPulled(true)
              void Promise.all([query.refetch(), supporters.refetch(), viewer ? own.refetch() : null]).finally(() =>
                setPulled(false),
              )
            }}
            progressBackgroundColor={colors.elev}
            progressViewOffset={insets.top}
            refreshing={pulled}
            tintColor={colors.muted}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <View style={{ paddingTop: insets.top + 56 }}>
          <View style={styles.pad}>
            <PostMedia post={post} />
          </View>
        </View>

        <View style={[styles.pad, styles.head]}>
          <View style={styles.tags}>
            <KindTag detail={termsOf(post)} kind={post.kind} />
            {open ? null : <Label color={colors.warning} text={statusLabel(post)} />}
          </View>
          {post.content?.media.some((item) => item.kind === 'image') ? (
            <Text style={type.display}>{post.title}</Text>
          ) : null}

          <PressableScale
            accessibilityRole="link"
            onPress={() => router.push({ params: { handle: profileRoute(post.author) }, pathname: '/u/[handle]' })}
            style={styles.author}
            testID="post-author"
          >
            <Avatar author={post.author} size={40} />
            <View style={styles.authorText}>
              <Text numberOfLines={1} style={type.title}>
                {nameOf(post.author)}
              </Text>
              <Text numberOfLines={1} style={type.small}>
                {handleOf(post.author)}
              </Text>
            </View>
            <Feather color={colors.faint} name="chevron-right" size={18} />
          </PressableScale>
        </View>

        <View style={[styles.pad, styles.block]}>
          <View style={styles.figure}>
            <Text
              adjustsFontSizeToFit
              numberOfLines={1}
              style={[type.statHero, styles.figureAmount]}
              testID="post-raised"
            >
              {formatUsd(post.raisedAmount)}
            </Text>
            {isAuction ? null : <Text style={type.stat}>{percent}%</Text>}
          </View>
          <Text style={type.bodyMuted}>
            {isAuction ? 'in the pot, all of it for the creator' : `raised of ${formatUsd(post.goalAmount)}`}
          </Text>
          {isAuction ? null : <Progress percent={percent} />}
          <StatGrid>
            <StatCell
              caption={post.supporterCount === 1 ? 'Supporter' : 'Supporters'}
              value={String(post.supporterCount)}
            />
            <StatCell caption={open ? 'Left' : 'Status'} value={open ? timeLeft(post.deadlineTs) : statusLabel(post)} />
            {post.kind === 'promise' ? <StatCell caption="Bond at stake" value={formatUsd(post.bondAmount)} /> : null}
            {mine ? <StatCell caption="You put in" value={formatUsd(mine.amount)} /> : null}
          </StatGrid>
        </View>

        {isAuction && post.auction ? (
          <View style={styles.pad}>
            <WheelReplay auction={post.auction} />
          </View>
        ) : null}

        {isAuction ? (
          <View style={styles.pad}>
            <Options onSelect={setOption} open={open && !isCreator} post={post} selected={selected} />
          </View>
        ) : null}

        {post.content?.description ? (
          <View style={[styles.pad, styles.block]}>
            <Text style={type.eyebrow}>About</Text>
            <Text style={type.body}>{post.content.description}</Text>
          </View>
        ) : null}

        <View style={[styles.pad, styles.block]}>
          <Text style={type.eyebrow}>How the money works</Text>
          <Text style={type.bodyMuted}>{escrowRule(post)}</Text>
          <PressableScale onPress={() => openExplorerAddress(post.address)} style={styles.link} testID="post-explorer">
            <Text style={styles.linkText}>The post account on Solana Explorer</Text>
            <Feather color={colors.muted} name="arrow-up-right" size={16} />
          </PressableScale>
        </View>

        {list.length > 0 ? (
          <View style={[styles.pad, styles.block]}>
            <Text style={type.eyebrow}>Supporters</Text>
            {list.slice(0, 6).map((supporter) => (
              <PressableScale
                key={supporter.wallet}
                onPress={() =>
                  router.push({ params: { handle: profileRoute(supporter.author) }, pathname: '/u/[handle]' })
                }
                style={styles.supporter}
              >
                <Avatar author={supporter.author} size={32} />
                <Text numberOfLines={1} style={[type.body, styles.supporterName]}>
                  {nameOf(supporter.author)}
                </Text>
                <Text style={type.statSmall}>{formatUsd(supporter.amount)}</Text>
              </PressableScale>
            ))}
          </View>
        ) : null}
      </ScrollView>

      <LinearGradient
        colors={['rgba(0, 0, 0, 0.94)', 'rgba(0, 0, 0, 0.7)', 'rgba(0, 0, 0, 0)']}
        pointerEvents="none"
        style={[styles.topScrim, { height: insets.top + 84 }]}
      />
      <View style={[styles.topBar, styles.topBarFloating, { top: insets.top + 8 }]}>
        <BackButton />
        <IconButton
          icon="share-2"
          label="Share"
          onPress={() => {
            haptics.tap()
            void Share.share({ message: `${post.title}: ${AppConfig.apiUrl}/p/${post.address}` }).catch(() => undefined)
          }}
        />
      </View>

      <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 12) + 4 }]}>
        {open && !isCreator ? (
          <Button
            onPress={() => setPaying(true)}
            testID="post-support"
            title={isAuction && options[selected] ? `Back “${options[selected].label}”` : 'Support'}
          />
        ) : (
          <Text style={[type.small, styles.closed]}>
            {isCreator ? 'This is your post: supporters fund it, you cannot.' : 'This post no longer accepts money.'}
          </Text>
        )}
      </View>

      <PaySheet
        action={isAuction ? 'Back with' : 'Support with'}
        build={(payer, amount) =>
          contribute(
            payer,
            { address: post.address as Address, creator: post.creator as Address },
            amount,
            isAuction ? { index: selected } : undefined,
          )
        }
        doneCaption={`in the escrow of ${handleOf(post.author)}'s ${kindLabel[post.kind].toLowerCase()}`}
        eyebrow={
          isAuction && options[selected] ? `Back · ${options[selected].label}` : `Support · ${kindLabel[post.kind]}`
        }
        minimum={minimum}
        onClose={() => setPaying(false)}
        onFaucet={() => {
          setPaying(false)
          setTab('wallet')
          router.dismissAll()
        }}
        rule={escrowRule(post)}
        title={post.title}
        visible={paying}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  author: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  authorText: {
    flex: 1,
  },
  block: {
    gap: 12,
    marginTop: 28,
  },
  bottom: {
    backgroundColor: 'rgba(0, 0, 0, 0.92)',
    borderTopColor: colors.line,
    borderTopWidth: StyleSheet.hairlineWidth,
    bottom: 0,
    left: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    position: 'absolute',
    right: 0,
  },
  closed: {
    paddingVertical: 14,
    textAlign: 'center',
  },
  figure: {
    alignItems: 'baseline',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
  },
  figureAmount: {
    flexShrink: 1,
  },
  head: {
    gap: 14,
    marginTop: 18,
  },
  link: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  linkText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 14,
    textDecorationLine: 'underline',
  },
  loading: {
    gap: 16,
    padding: 16,
  },
  loadingFigure: {
    height: 56,
    width: '50%',
  },
  loadingMedia: {
    aspectRatio: 4 / 3,
    borderRadius: 12,
    width: '100%',
  },
  loadingTitle: {
    height: 28,
    width: '80%',
  },
  mono: {
    color: colors.faint,
    fontFamily: fonts.mono,
    fontSize: 12,
  },
  option: {
    borderColor: colors.line,
    borderRadius: radius.tile,
    borderWidth: 1,
    gap: 8,
    padding: 14,
  },
  optionChosen: {
    backgroundColor: 'rgba(20, 241, 149, 0.06)',
    borderColor: colors.green,
  },
  optionHead: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  optionLabel: {
    flex: 1,
  },
  options: {
    gap: 8,
  },
  pad: {
    paddingHorizontal: 16,
  },
  radio: {
    borderColor: colors.lineStrong,
    borderRadius: 9,
    borderWidth: 1.5,
    height: 18,
    width: 18,
  },
  radioOn: {
    backgroundColor: colors.green,
    borderColor: colors.green,
  },
  screen: {
    backgroundColor: colors.bg,
    flex: 1,
  },
  supporter: {
    alignItems: 'center',
    borderTopColor: colors.line,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 10,
  },
  supporterName: {
    flex: 1,
  },
  tags: {
    gap: 8,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  topBarFloating: {
    left: 0,
    position: 'absolute',
    right: 0,
  },
  topScrim: {
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
})
