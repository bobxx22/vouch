import type { AuthorDto, PostDto, ProfileDto } from '@/api/types'

/** Posts and people shaped like the API's answers, for screen tests. */

const DAY = 86_400
const now = Math.floor(Date.now() / 1000)

export const SAM: AuthorDto = {
  avatarUrl: null,
  displayName: 'Sam Okafor',
  username: 'sam',
  wallet: '3GZTYhmJqN57rb9GfHFsmnkXPdJZynHae7xue6y4cngU',
}

export const NOVA: AuthorDto = {
  avatarUrl: 'https://example.com/nova.png',
  displayName: 'Nova Reyes',
  username: 'nova',
  wallet: 'HQgN6cXPd7zmyKWhBSD5KBn3kwFq8BEbWeX2EpD5YeiA',
}

export const SUPPORTER = '6v8Wy9TEhfZXzdXVspXYs7bh42N7B7z9jALkz83yxKoC'

const base = {
  bondAmount: '0',
  bondSlashed: false,
  claimedAmount: '0',
  comments: 0,
  createdTs: now - DAY,
  deadlineTs: now + 3 * DAY,
  deliverByTs: 0,
  fundingMode: 'keepWhatYouRaise',
  likes: 0,
  proofTs: 0,
  refundedAmount: '0',
  reviewDeadlineTs: 0,
  reviewSecs: 0,
  status: 'active',
} as const

export const ASK: PostDto = {
  ...base,
  address: 'EcxLCYnYyPvMf4hf7zr5UZdPXc92MwE7Jf8JYeYBHiVZ',
  author: SAM,
  content: {
    description: 'A second monitor keeps the editor on stream and chat on the side.',
    media: [{ height: 900, key: 'a.png', kind: 'image', url: 'https://example.com/a.png', width: 1200 }],
  },
  creator: SAM.wallet,
  goalAmount: '150000000',
  id: '4',
  kind: 'ask',
  raisedAmount: '16000000',
  supporterCount: 2,
  title: 'A second monitor for streaming code',
}

export const PROMISE: PostDto = {
  ...base,
  address: 'B7JnUxb7GVS7sMiquKEyg1RYXrDpU18yPUZSwjCSkZYL',
  author: SAM,
  bondAmount: '20000000',
  content: { description: 'A landing page in a week, or the bond is yours.', media: [] },
  creator: SAM.wallet,
  goalAmount: '200000000',
  id: '5',
  kind: 'promise',
  raisedAmount: '50000000',
  reviewSecs: 2 * DAY,
  supporterCount: 3,
  title: 'A landing page for your project in seven days',
}

export const AUCTION: PostDto = {
  ...base,
  address: '3CZandZ82ddtEWjm9EGyBkMWdbDJFwJ6BdEjSZodrFHm',
  auction: {
    allowViewerOptions: false,
    eliminationOrder: [],
    minContribution: '1000000',
    mode: 'wheelElimination',
    newOptionMin: '0',
    options: [
      { amount: '4000000', backers: 1, label: 'Hollow Knight' },
      { amount: '12000000', backers: 2, label: 'Outer Wilds' },
      { amount: '0', backers: 0, label: 'Celeste' },
    ],
    randomness: '0'.repeat(64),
    settledTs: 0,
    winnerIndex: 255,
  },
  author: NOVA,
  content: { description: 'Chat decides what I play next.', media: [] },
  creator: NOVA.wallet,
  goalAmount: '0',
  id: '1',
  kind: 'auction',
  raisedAmount: '16000000',
  supporterCount: 3,
  title: 'What should I play next?',
}

export const NOVA_PROFILE: ProfileDto = {
  ...NOVA,
  asksFunded: 0,
  auctionsHeld: 1,
  bio: 'Variety streamer. Chat decides what I play.',
  closed: false,
  createdTs: now - 30 * DAY,
  followers: 3,
  following: 3,
  links: ['https://twitch.tv/novareyes'],
  onChain: true,
  postCount: 4,
  promisesBroken: 0,
  promisesKept: 0,
  totalReceived: '36500000',
  totalTips: '17500000',
}
