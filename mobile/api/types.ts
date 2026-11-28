/**
 * JSON shapes of the Vouch API, the part the phone reads. They mirror
 * `app/src/lib/shared/types.ts` in the web app.
 *
 * Token amounts travel as decimal strings of base units (USDC has 6 decimals) because they
 * are 64-bit on-chain; timestamps are Unix seconds.
 */

export type PostKindName = 'ask' | 'promise' | 'auction'

export type PostStatusName =
  'active' | 'delivering' | 'inReview' | 'disputed' | 'spinning' | 'succeeded' | 'paid' | 'failed' | 'cancelled'

export type FundingModeName = 'keepWhatYouRaise' | 'allOrNothing'
export type AuctionModeName = 'wheelElimination' | 'wheelInstant' | 'topWins'

export type MediaRef = {
  key: string
  url: string
  kind: 'image' | 'video'
  width?: number
  height?: number
}

export type PostContent = {
  description: string
  media: MediaRef[]
}

export type AuthorDto = {
  wallet: string
  username: string | null
  displayName: string | null
  avatarUrl: string | null
}

export type AuctionOptionDto = {
  label: string
  amount: string
  backers: number
}

export type AuctionDto = {
  mode: AuctionModeName
  allowViewerOptions: boolean
  minContribution: string
  newOptionMin: string
  options: AuctionOptionDto[]
  settledTs: number
  /** Hex of the 32-byte VRF output; all zeroes until settled (and for "top wins"). */
  randomness: string
  /** 255 until settled. */
  winnerIndex: number
  eliminationOrder: number[]
}

export type PostDto = {
  address: string
  creator: string
  id: string
  kind: PostKindName
  /** Status after applying time-based transitions that are due (what the program would see). */
  status: PostStatusName
  fundingMode: FundingModeName
  goalAmount: string
  raisedAmount: string
  claimedAmount: string
  refundedAmount: string
  supporterCount: number
  createdTs: number
  deadlineTs: number
  title: string
  bondAmount: string
  deliverByTs: number
  reviewSecs: number
  reviewDeadlineTs: number
  proofTs: number
  bondSlashed: boolean
  auction?: AuctionDto
  content?: PostContent
  author: AuthorDto
  likes: number
  comments: number
}

export type FeedPageDto = {
  posts: PostDto[]
  nextCursor: string | null
}

export type PostResponse = {
  post: PostDto
  /** The viewer's own contribution, when `?viewer=` was given and one exists. */
  contribution: { amount: string; approved: boolean } | null
}

export type ProfileDto = AuthorDto & {
  bio: string | null
  links: string[]
  /** Whether the on-chain profile (and therefore the username) exists. */
  onChain: boolean
  createdTs: number
  postCount: number
  totalReceived: string
  totalTips: string
  asksFunded: number
  promisesKept: number
  promisesBroken: number
  auctionsHeld: number
  followers: number
  following: number
  closed: boolean
}

export type PersonDto = AuthorDto & {
  bio: string | null
  onChain: boolean
  followers: number
}

export type SupporterDto = {
  wallet: string
  amount: string
  author: AuthorDto
}

export type FaucetResult = {
  signature: string
  /** Base units of test USDC sent; "0" while the wallet's cooldown is running. */
  usdc: string
  /** Lamports sent along, "0" when the wallet had enough. */
  sol: string
  usdcWaitSecs: number
}
