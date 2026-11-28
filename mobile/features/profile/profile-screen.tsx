import Feather from '@expo/vector-icons/Feather'
import type { Address } from '@solana/kit'
import { LinearGradient } from 'expo-linear-gradient'
import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { RefreshControl, ScrollView, Share, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { api, ApiError } from '@/api/client'
import { keys } from '@/api/queries'
import type { PostDto, ProfileDto } from '@/api/types'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/kind-tag'
import { PressableScale } from '@/components/ui/pressable-scale'
import { BackButton, IconButton, Notice, Skeleton, StatCell, StatGrid } from '@/components/ui/states'
import { AppConfig } from '@/constants/app-config'
import { colors, fonts, kindColor, kindLabel, type } from '@/constants/theme'
import { setTab } from '@/features/home/tab-store'
import { PaySheet } from '@/features/pay/pay-sheet'
import { tip } from '@/solana/actions'
import { formatUsd, formatUsdCompact, handleOf, nameOf, percentOf, statusLabel } from '@/utils/format'
import { haptics } from '@/utils/haptics'
import { openExplorerAddress, openUrl } from '@/utils/links'

/** Promises kept out of promises judged; "New" while none was judged (see docs/architecture.md). */
function reliability(profile: ProfileDto): string {
  const judged = profile.promisesKept + profile.promisesBroken
  return judged === 0 ? 'New' : `${Math.round((profile.promisesKept / judged) * 100)}%`
}

function PostRow({ post }: { post: PostDto }) {
  const router = useRouter()
  return (
    <PressableScale
      accessibilityRole="link"
      onPress={() => router.push({ params: { address: post.address }, pathname: '/post/[address]' })}
      style={styles.post}
      testID={`profile-post-${post.address}`}
    >
      <View style={[styles.postDot, { backgroundColor: kindColor[post.kind] }]} />
      <View style={styles.postText}>
        <Text numberOfLines={2} style={type.title}>
          {post.title}
        </Text>
        <Text numberOfLines={1} style={type.small}>
          {kindLabel[post.kind]} · {statusLabel(post)}
          {post.kind === 'auction'
            ? ''
            : ` · ${percentOf(post.raisedAmount, post.goalAmount)}% of ${formatUsdCompact(post.goalAmount)}`}
        </Text>
      </View>
      <Text style={type.statSmall}>{formatUsdCompact(post.raisedAmount)}</Text>
    </PressableScale>
  )
}

/**
 * A creator by @username: who they are, their record as the program counted it, their posts,
 * and a tip that goes straight to their wallet (`supporter_tip_creator`).
 */
export function ProfileScreen({ handle }: { handle: string }) {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { account } = useSeekerWallet()
  const [tipping, setTipping] = useState(false)
  const [pulled, setPulled] = useState(false)

  const query = useQuery({
    queryFn: () => api.profile(handle),
    queryKey: keys.profile(handle),
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
  })
  const profile = query.data?.profile
  const posts = useQuery({
    enabled: Boolean(profile),
    queryFn: () => api.postsBy(profile!.wallet),
    queryKey: keys.postsBy(profile?.wallet ?? ''),
  })
  // Lifetime support of this creator by the connected wallet: the on-chain number that
  // supporter-only stories are gated on.
  const support = useQuery({
    enabled: Boolean(profile && account && account.address !== profile.wallet),
    queryFn: () => api.supportOf(account!.address, profile!.wallet),
    queryKey: keys.support(account?.address ?? '', profile?.wallet ?? ''),
  })

  if (!profile) {
    const missing = query.error instanceof ApiError && query.error.status === 404
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
        <View style={styles.topBar}>
          <BackButton />
        </View>
        {query.isError ? (
          <Notice
            action={missing ? undefined : 'Try again'}
            body={missing ? 'Usernames are claimed on-chain. Check the spelling.' : describe(query.error)}
            onAction={() => void query.refetch()}
            title={missing ? `Nobody goes by @${handle.replace(/^@/, '')}` : 'This profile did not load'}
          />
        ) : (
          <View style={styles.loading}>
            <Skeleton style={styles.loadingAvatar} />
            <Skeleton style={styles.loadingName} />
            <Skeleton style={styles.loadingGrid} />
          </View>
        )}
      </View>
    )
  }

  const own = account?.address === profile.wallet
  const list = posts.data?.posts ?? []
  const supported = support.data?.supportTotal ? BigInt(support.data.supportTotal) : 0n
  const link = profile.links[0]

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 132 + insets.bottom, paddingTop: insets.top + 60 }}
        refreshControl={
          <RefreshControl
            colors={[colors.purple, colors.green]}
            onRefresh={() => {
              setPulled(true)
              void Promise.all([query.refetch(), posts.refetch(), support.refetch()]).finally(() => setPulled(false))
            }}
            progressBackgroundColor={colors.elev}
            progressViewOffset={insets.top}
            refreshing={pulled}
            tintColor={colors.muted}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.pad}>
          <Avatar author={profile} ring size={88} />
          <Text style={[type.displayLarge, styles.name]} testID="profile-name">
            {nameOf(profile)}
          </Text>
          <Text style={type.bodyMuted}>{handleOf(profile)}</Text>
          {profile.bio ? <Text style={[type.body, styles.bio]}>{profile.bio}</Text> : null}
          {link ? (
            <PressableScale onPress={() => void openUrl(link)} style={styles.link}>
              <Feather color={colors.muted} name="link" size={14} />
              <Text numberOfLines={1} style={styles.linkText}>
                {link.replace(/^https?:\/\//, '')}
              </Text>
            </PressableScale>
          ) : null}

          <View style={styles.block}>
            <StatGrid>
              <StatCell caption="Received" value={formatUsdCompact(profile.totalReceived)} />
              <StatCell
                caption={profile.followers === 1 ? 'Follower' : 'Followers'}
                value={String(profile.followers)}
              />
              <StatCell caption="Reliability" value={reliability(profile)} />
              <StatCell
                caption="Track record"
                value={String(profile.asksFunded + profile.promisesKept + profile.auctionsHeld)}
              />
            </StatGrid>
          </View>

          {supported > 0n ? (
            <View style={styles.supported}>
              <Label color={colors.green} text={`You supported ${handleOf(profile)} with ${formatUsd(supported)}`} />
              <Text style={type.small}>
                Counted on-chain per supporter. Stories for supporters unlock on this number.
              </Text>
            </View>
          ) : null}

          {profile.onChain ? (
            <PressableScale
              onPress={() => openExplorerAddress(profile.wallet)}
              style={styles.link}
              testID="profile-explorer"
            >
              <Text style={styles.linkText}>Wallet on Solana Explorer</Text>
              <Feather color={colors.muted} name="arrow-up-right" size={16} />
            </PressableScale>
          ) : null}
        </View>

        <View style={styles.block}>
          <Text style={[type.eyebrow, styles.pad]}>Posts</Text>
          {posts.isPending ? (
            <View style={[styles.pad, styles.loadingPosts]}>
              <Skeleton style={styles.loadingPost} />
              <Skeleton style={styles.loadingPost} />
            </View>
          ) : list.length === 0 ? (
            <Text style={[type.bodyMuted, styles.pad, styles.empty]}>Nothing posted yet.</Text>
          ) : (
            list.map((post) => <PostRow key={post.address} post={post} />)
          )}
        </View>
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
            const path = profile.username ? `/u/${profile.username}` : `/u/${profile.wallet}`
            void Share.share({ message: `${nameOf(profile)} on Vouch: ${AppConfig.apiUrl}${path}` }).catch(
              () => undefined,
            )
          }}
        />
      </View>

      <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 12) + 4 }]}>
        {own ? (
          <Text style={[type.small, styles.closed]}>This is you. Tips come from other wallets.</Text>
        ) : profile.onChain ? (
          <Button onPress={() => setTipping(true)} testID="profile-tip" title={`Tip ${handleOf(profile)}`} />
        ) : (
          <Text style={[type.small, styles.closed]}>No on-chain profile yet, so tips cannot be counted.</Text>
        )}
      </View>

      <PaySheet
        action="Tip"
        build={(payer, amount) => tip(payer, profile.wallet as Address, amount)}
        doneCaption={`tipped to ${handleOf(profile)}, straight to their wallet`}
        eyebrow="Tip"
        onClose={() => setTipping(false)}
        onFaucet={() => {
          setTipping(false)
          setTab('wallet')
          router.dismissAll()
        }}
        rule={`A tip goes straight to ${handleOf(profile)}'s wallet: no escrow and no refund. The program adds it to your lifetime support of this creator, the number their supporter-only stories check.`}
        title={nameOf(profile)}
        visible={tipping}
      />
    </View>
  )
}

function describe(error: unknown): string | undefined {
  return error instanceof Error ? error.message : undefined
}

const styles = StyleSheet.create({
  bio: {
    marginTop: 12,
  },
  block: {
    gap: 8,
    marginTop: 24,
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
  empty: {
    paddingVertical: 12,
  },
  link: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexDirection: 'row',
    gap: 6,
    marginTop: 12,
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
  loadingAvatar: {
    borderRadius: 44,
    height: 88,
    width: 88,
  },
  loadingGrid: {
    borderRadius: 12,
    height: 140,
    width: '100%',
  },
  loadingName: {
    height: 34,
    width: '60%',
  },
  loadingPost: {
    height: 56,
    width: '100%',
  },
  loadingPosts: {
    gap: 10,
  },
  name: {
    marginTop: 16,
  },
  pad: {
    paddingHorizontal: 16,
  },
  post: {
    alignItems: 'center',
    borderBottomColor: colors.line,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  postDot: {
    borderRadius: 4,
    height: 8,
    width: 8,
  },
  postText: {
    flex: 1,
    gap: 2,
  },
  screen: {
    backgroundColor: colors.bg,
    flex: 1,
  },
  supported: {
    gap: 6,
    marginTop: 20,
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
