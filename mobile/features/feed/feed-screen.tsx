import { InfiniteData, useInfiniteQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { api } from '@/api/client'
import { keys } from '@/api/queries'
import type { FeedPageDto, PostDto, PostKindName } from '@/api/types'
import { Mark } from '@/components/ui/mark'
import { PressableScale } from '@/components/ui/pressable-scale'
import { Notice, Skeleton } from '@/components/ui/states'
import { colors, fonts, type } from '@/constants/theme'
import { PostCard } from '@/features/feed/post-card'
import { WalletPill } from '@/features/wallet/wallet-pill'

const TABS: { kind: PostKindName | undefined; label: string }[] = [
  { kind: undefined, label: 'All' },
  { kind: 'ask', label: 'Asks' },
  { kind: 'promise', label: 'Promises' },
  { kind: 'auction', label: 'Auctions' },
]

/** A card is "in focus" when most of it is on screen; only that one wears the gradient. */
const VIEWABILITY = { itemVisiblePercentThreshold: 60 }

function FeedSkeleton() {
  return (
    <View style={styles.skeletons}>
      {[0, 1].map((item) => (
        <View key={item} style={styles.skeletonCard}>
          <View style={styles.skeletonAuthor}>
            <Skeleton style={styles.skeletonAvatar} />
            <Skeleton style={styles.skeletonName} />
          </View>
          <Skeleton style={styles.skeletonMedia} />
          <Skeleton style={styles.skeletonLine} />
          <Skeleton style={styles.skeletonBar} />
        </View>
      ))}
    </View>
  )
}

/**
 * Open posts, newest first, straight from the program's accounts (through the Vouch API):
 * pull down to refresh, scroll to load the next page.
 */
export function FeedScreen({ onOpenWallet }: { onOpenWallet: () => void }) {
  const insets = useSafeAreaInsets()
  const [kind, setKind] = useState<PostKindName | undefined>(undefined)
  const [focused, setFocused] = useState<string | null>(null)
  const [pulled, setPulled] = useState(false)

  const feed = useInfiniteQuery<FeedPageDto, Error, InfiniteData<FeedPageDto>, readonly string[], string | null>({
    getNextPageParam: (last) => last.nextCursor,
    initialPageParam: null,
    queryFn: ({ pageParam }) => api.feed({ cursor: pageParam, kind }),
    queryKey: keys.feed(kind),
  })

  // The order by funding can move a post across a page boundary: keep the first sighting.
  const seen = new Set<string>()
  const posts: PostDto[] = []
  for (const page of feed.data?.pages ?? []) {
    for (const post of page.posts) {
      if (!seen.has(post.address)) {
        seen.add(post.address)
        posts.push(post)
      }
    }
  }

  // FlatList wants the same function for its whole life.
  const [onViewable] = useState(() => (info: { viewableItems: { isViewable: boolean; item: PostDto }[] }) => {
    const first = info.viewableItems.find((token) => token.isViewable)
    if (first?.item) setFocused(first.item.address)
  })

  const focusedAddress = focused ?? posts[0]?.address ?? null

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View style={styles.brand}>
          <Mark size={20} />
          <Text style={styles.wordmark}>Vouch</Text>
        </View>
        <WalletPill onPress={onOpenWallet} />
      </View>

      <View style={styles.tabs}>
        {TABS.map((tab) => {
          const selected = tab.kind === kind
          return (
            <PressableScale
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              feedback="select"
              key={tab.label}
              onPress={() => setKind(tab.kind)}
              style={styles.tab}
              testID={`feed-tab-${tab.label.toLowerCase()}`}
            >
              <Text style={[styles.tabLabel, selected ? styles.tabLabelSelected : null]}>{tab.label}</Text>
              <View style={[styles.tabLine, selected ? styles.tabLineSelected : null]} />
            </PressableScale>
          )
        })}
      </View>

      {feed.isPending ? (
        <FeedSkeleton />
      ) : feed.isError && posts.length === 0 ? (
        <Notice
          action="Try again"
          body={feed.error instanceof Error ? feed.error.message : undefined}
          onAction={() => void feed.refetch()}
          title="The feed did not load"
        />
      ) : (
        <FlatList
          ListEmptyComponent={
            <Notice body="Pull down to refresh, or pick another kind." title="Nothing is open here right now" />
          }
          ListFooterComponent={
            feed.isFetchingNextPage ? <ActivityIndicator color={colors.muted} style={styles.footer} /> : undefined
          }
          contentContainerStyle={{ paddingBottom: 24 }}
          data={posts}
          keyExtractor={(post) => post.address}
          onEndReached={() => {
            if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage()
          }}
          onEndReachedThreshold={0.6}
          onViewableItemsChanged={onViewable}
          refreshControl={
            <RefreshControl
              colors={[colors.purple, colors.green]}
              onRefresh={() => {
                setPulled(true)
                void feed.refetch().finally(() => setPulled(false))
              }}
              progressBackgroundColor={colors.elev}
              refreshing={pulled}
              tintColor={colors.muted}
            />
          }
          renderItem={({ item }) => <PostCard focused={item.address === focusedAddress} post={item} />}
          showsVerticalScrollIndicator={false}
          testID="feed-list"
          viewabilityConfig={VIEWABILITY}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  brand: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  footer: {
    paddingVertical: 20,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    height: 56,
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  screen: {
    backgroundColor: colors.bg,
    flex: 1,
  },
  skeletonAuthor: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  skeletonAvatar: {
    borderRadius: 18,
    height: 36,
    width: 36,
  },
  skeletonBar: {
    height: 6,
    width: '100%',
  },
  skeletonCard: {
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 18,
  },
  skeletonLine: {
    height: 30,
    width: '45%',
  },
  skeletonMedia: {
    aspectRatio: 4 / 3,
    borderRadius: 12,
    width: '100%',
  },
  skeletonName: {
    height: 16,
    width: 140,
  },
  skeletons: {
    flex: 1,
  },
  tab: {
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  tabLabel: {
    ...type.body,
    color: colors.muted,
    fontFamily: fonts.medium,
    paddingVertical: 10,
  },
  tabLabelSelected: {
    color: colors.ink,
  },
  tabLine: {
    alignSelf: 'stretch',
    backgroundColor: 'transparent',
    height: 2,
  },
  tabLineSelected: {
    backgroundColor: colors.green,
  },
  tabs: {
    borderBottomColor: colors.line,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    paddingHorizontal: 4,
  },
  wordmark: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 22,
    letterSpacing: -0.7,
  },
})
