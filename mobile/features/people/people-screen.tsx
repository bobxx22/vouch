import Feather from '@expo/vector-icons/Feather'
import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator, FlatList, Keyboard, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { api } from '@/api/client'
import { keys } from '@/api/queries'
import type { PersonDto } from '@/api/types'
import { Avatar } from '@/components/ui/avatar'
import { PressableScale } from '@/components/ui/pressable-scale'
import { Notice } from '@/components/ui/states'
import { colors, fonts, radius, type } from '@/constants/theme'
import { handleOf, nameOf, plural, profileRoute } from '@/utils/format'

function useDebounced(value: string, ms: number): string {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [ms, value])
  return settled
}

function PersonRow({ person }: { person: PersonDto }) {
  const router = useRouter()
  return (
    <PressableScale
      accessibilityRole="link"
      onPress={() => {
        Keyboard.dismiss()
        router.push({ params: { handle: profileRoute(person) }, pathname: '/u/[handle]' })
      }}
      style={styles.row}
      testID={`person-${person.username ?? person.wallet}`}
    >
      <Avatar author={person} size={44} />
      <View style={styles.rowText}>
        <Text numberOfLines={1} style={type.title}>
          {nameOf(person)}
        </Text>
        <Text numberOfLines={1} style={type.small}>
          {handleOf(person)} · {plural(person.followers, 'follower')}
        </Text>
        {person.bio ? (
          <Text numberOfLines={1} style={type.small}>
            {person.bio}
          </Text>
        ) : null}
      </View>
      <Feather color={colors.faint} name="chevron-right" size={18} />
    </PressableScale>
  )
}

/** Find a creator by @username or name; a typed username opens the profile directly. */
export function PeopleScreen() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const [text, setText] = useState('')
  const query = useDebounced(text.trim().replace(/^@/, ''), 300)

  const search = useQuery({
    enabled: query.length > 0,
    queryFn: () => api.searchPeople(query),
    queryKey: keys.people(query),
  })
  const suggested = useQuery({
    queryFn: async (): Promise<PersonDto[]> => {
      // Creators who have something open right now: the authors of the newest posts.
      const { posts } = await api.feed({})
      const authors = [...new Map(posts.map((post) => [post.author.wallet, post.author])).values()].slice(0, 6)
      const found = await Promise.all(
        authors.map((author) => api.profile(author.username ?? author.wallet).catch(() => null)),
      )
      const people = found.flatMap((entry) => (entry ? [entry.profile] : []))
      // Nothing open: fall back to the creators the API ranks by their on-chain record.
      return people.length > 0 ? people : (await api.suggestedPeople()).people
    },
    queryKey: keys.suggested(),
  })

  const searching = query.length > 0
  const people = searching ? (search.data?.people ?? []) : (suggested.data ?? [])
  const loading = searching ? search.isPending : suggested.isPending

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 12 }]}>
      <Text style={[type.display, styles.heading]}>
        People <Text style={styles.light}>to support</Text>
      </Text>
      <View style={styles.field}>
        <Feather color={colors.faint} name="search" size={18} />
        <TextInput
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={setText}
          onSubmitEditing={() => {
            const handle = text.trim().replace(/^@/, '')
            if (handle) router.push({ params: { handle }, pathname: '/u/[handle]' })
          }}
          placeholder="@username or name"
          placeholderTextColor={colors.faint}
          returnKeyType="go"
          selectionColor={colors.purple}
          style={styles.input}
          testID="people-search"
          value={text}
        />
        {text ? (
          <PressableScale accessibilityLabel="Clear" hitSlop={10} onPress={() => setText('')}>
            <Feather color={colors.muted} name="x" size={18} />
          </PressableScale>
        ) : null}
      </View>

      <Text style={[type.eyebrow, styles.section]}>{searching ? 'Results' : 'Creators with open posts'}</Text>
      {loading ? (
        <ActivityIndicator color={colors.muted} style={styles.spinner} />
      ) : (
        <FlatList
          ListEmptyComponent={
            <Notice
              body={
                searching ? 'Usernames are claimed on-chain; check the spelling.' : 'Pull the feed to find creators.'
              }
              title={searching ? `Nobody found for “${query}”` : 'No suggestions yet'}
            />
          }
          data={people}
          keyExtractor={(person) => person.wallet}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => <PersonRow person={item} />}
          showsVerticalScrollIndicator={false}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  field: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderColor: colors.line,
    borderRadius: radius.field,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    height: 48,
    marginHorizontal: 16,
    paddingHorizontal: 14,
  },
  heading: {
    marginBottom: 14,
    paddingHorizontal: 16,
  },
  input: {
    color: colors.ink,
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 16,
    padding: 0,
  },
  light: {
    color: colors.muted,
    fontFamily: fonts.light,
  },
  row: {
    alignItems: 'center',
    borderBottomColor: colors.line,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  rowText: {
    flex: 1,
    gap: 1,
  },
  screen: {
    backgroundColor: colors.bg,
    flex: 1,
  },
  section: {
    marginBottom: 4,
    marginTop: 22,
    paddingHorizontal: 16,
  },
  spinner: {
    marginTop: 32,
  },
})
