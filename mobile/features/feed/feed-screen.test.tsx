import { fireEvent, waitFor } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/api/client'
import { FeedScreen } from '@/features/feed/feed-screen'
import { ASK, AUCTION, PROMISE } from '@/test/fixtures'
import { renderScreen, walletMock } from '@/test/render'

const push = vi.fn()

vi.mock('expo-router', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => walletMock({ connected: false }) }))
vi.mock('@/api/client', async (original) => {
  const actual = await original<typeof import('@/api/client')>()
  return { ...actual, api: { ...actual.api, feed: vi.fn() } }
})

const feed = vi.mocked(api.feed)

describe('FeedScreen', () => {
  beforeEach(() => {
    push.mockClear()
    feed.mockReset()
    feed.mockResolvedValue({ nextCursor: null, posts: [ASK, PROMISE, AUCTION] })
  })

  it('says so when nothing is open', async () => {
    feed.mockResolvedValue({ nextCursor: null, posts: [] })
    const screen = await renderScreen(<FeedScreen onOpenWallet={() => undefined} />)
    await waitFor(() => expect(screen.getByText('Nothing is open here right now')).toBeTruthy())
  })

  it('says so when the feed fails, with a way to try again', async () => {
    feed.mockRejectedValue(new Error('No connection to Vouch. Check the internet and try again.'))
    const screen = await renderScreen(<FeedScreen onOpenWallet={() => undefined} />)
    await waitFor(() => expect(screen.getByText('The feed did not load')).toBeTruthy(), { timeout: 4000 })

    feed.mockResolvedValue({ nextCursor: null, posts: [ASK] })
    await fireEvent.press(screen.getByText('Try again'))
    await waitFor(() => expect(screen.getByText('A second monitor for streaming code')).toBeTruthy(), { timeout: 4000 })
  }, 15_000)

  it('lists the posts with their money and terms', async () => {
    const screen = await renderScreen(<FeedScreen onOpenWallet={() => undefined} />)

    await waitFor(() => expect(screen.getByText('A second monitor for streaming code')).toBeTruthy())
    // The ask: raised, goal and progress.
    expect(screen.getByText('of $150')).toBeTruthy()
    expect(screen.getByText('10%')).toBeTruthy()
    // A post without a picture shows its title on the backdrop.
    expect(screen.getByText('A landing page for your project in seven days')).toBeTruthy()
    // The auction: the pot and who leads.
    expect(screen.getByText('in the pot')).toBeTruthy()
    expect(screen.getByText(/Leading: Outer Wilds · \$12/)).toBeTruthy()
    // Nobody is connected.
    expect(screen.getByText('Connect')).toBeTruthy()
  })

  it('asks the API for one kind when a tab is chosen', async () => {
    const screen = await renderScreen(<FeedScreen onOpenWallet={() => undefined} />)
    await waitFor(() => expect(feed).toHaveBeenCalledWith({ cursor: null, kind: undefined }))

    feed.mockResolvedValue({ nextCursor: null, posts: [AUCTION] })
    await fireEvent.press(screen.getByTestId('feed-tab-auctions'))

    await waitFor(() => expect(feed).toHaveBeenCalledWith({ cursor: null, kind: 'auction' }))
    await waitFor(() => expect(screen.queryByText('A second monitor for streaming code')).toBeNull())
    await waitFor(() => expect(screen.getByText('What should I play next?')).toBeTruthy())
  })

  it('opens a post and its author', async () => {
    const screen = await renderScreen(<FeedScreen onOpenWallet={() => undefined} />)
    await waitFor(() => expect(screen.getByTestId(`post-${ASK.address}`)).toBeTruthy())

    await fireEvent.press(screen.getByTestId(`post-${ASK.address}`))
    expect(push).toHaveBeenCalledWith({ params: { address: ASK.address }, pathname: '/post/[address]' })

    await fireEvent.press(screen.getAllByText('Sam Okafor')[0])
    expect(push).toHaveBeenCalledWith({ params: { handle: 'sam' }, pathname: '/u/[handle]' })
  })
})
