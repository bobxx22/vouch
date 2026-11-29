import { fireEvent, waitFor } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/api/client'
import type { AuthorDto, PersonDto } from '@/api/types'
import { PeopleScreen } from '@/features/people/people-screen'
import { ASK, AUCTION, NOVA, NOVA_PROFILE, PROMISE, SAM } from '@/test/fixtures'
import { renderScreen } from '@/test/render'

const router = { push: vi.fn() }

vi.mock('expo-router', () => ({ useRouter: () => router }))
vi.mock('@/api/client', async (original) => {
  const actual = await original<typeof import('@/api/client')>()
  return {
    ...actual,
    api: { ...actual.api, feed: vi.fn(), profile: vi.fn(), searchPeople: vi.fn(), suggestedPeople: vi.fn() },
  }
})

const person = (author: AuthorDto, followers: number): PersonDto => ({
  ...author,
  bio: 'Streams and builds.',
  followers,
  onChain: true,
})

describe('PeopleScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // Three open posts by two creators.
    vi.mocked(api.feed).mockResolvedValue({ nextCursor: null, posts: [ASK, PROMISE, AUCTION] })
    vi.mocked(api.profile).mockImplementation(async (handle) => ({
      profile: handle === 'nova' ? NOVA_PROFILE : { ...NOVA_PROFILE, ...SAM, bio: 'Builds in public.', followers: 1 },
    }))
    vi.mocked(api.suggestedPeople).mockResolvedValue({ people: [person(NOVA, 3)] })
    vi.mocked(api.searchPeople).mockResolvedValue({ people: [person(SAM, 1)] })
  })

  it('lists the creators who have something open, once each', async () => {
    const screen = await renderScreen(<PeopleScreen />)

    await waitFor(() => expect(screen.getByText('Nova Reyes')).toBeTruthy())
    expect(screen.getByText('Creators with open posts')).toBeTruthy()
    expect(screen.getByText('@nova · 3 followers')).toBeTruthy()
    expect(screen.getByText('@sam · 1 follower')).toBeTruthy()
    expect(screen.getAllByText('Sam Okafor')).toHaveLength(1)
    expect(api.profile).toHaveBeenCalledTimes(2)
    expect(api.suggestedPeople).not.toHaveBeenCalled()

    await fireEvent.press(screen.getByTestId('person-nova'))
    expect(router.push).toHaveBeenCalledWith({ params: { handle: 'nova' }, pathname: '/u/[handle]' })
  })

  it('falls back to the suggested creators when nothing is open', async () => {
    vi.mocked(api.feed).mockResolvedValue({ nextCursor: null, posts: [] })
    const screen = await renderScreen(<PeopleScreen />)
    await waitFor(() => expect(screen.getByText('Nova Reyes')).toBeTruthy())
    expect(api.suggestedPeople).toHaveBeenCalledTimes(1)
  })

  it('searches as you type, without the @', async () => {
    const screen = await renderScreen(<PeopleScreen />)

    await fireEvent.changeText(screen.getByTestId('people-search'), '@sam')

    await waitFor(() => expect(api.searchPeople).toHaveBeenCalledWith('sam'), { timeout: 3000 })
    await waitFor(() => expect(screen.getByText('Results')).toBeTruthy())
    expect(screen.getByText('Sam Okafor')).toBeTruthy()
  })

  it('opens a typed username directly', async () => {
    const screen = await renderScreen(<PeopleScreen />)
    await fireEvent.changeText(screen.getByTestId('people-search'), '@tomas')
    await fireEvent(screen.getByTestId('people-search'), 'submitEditing')
    expect(router.push).toHaveBeenCalledWith({ params: { handle: 'tomas' }, pathname: '/u/[handle]' })
  })

  it('says so when nobody matches', async () => {
    vi.mocked(api.searchPeople).mockResolvedValue({ people: [] })
    const screen = await renderScreen(<PeopleScreen />)
    await fireEvent.changeText(screen.getByTestId('people-search'), 'zzz')
    await waitFor(() => expect(screen.getByText('Nobody found for “zzz”')).toBeTruthy(), { timeout: 3000 })
  })
})
