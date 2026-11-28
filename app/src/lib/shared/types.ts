import type { StoryOverlay } from "./story-overlay";

/**
 * JSON shapes exchanged between the API routes and the browser.
 *
 * Token amounts travel as decimal strings of base units (USDC has 6 decimals) because they
 * are 64-bit on-chain; timestamps are Unix seconds.
 */

export type PostKindName = "ask" | "promise" | "auction";

export type PostStatusName =
  | "active"
  | "delivering"
  | "inReview"
  | "disputed"
  | "spinning"
  | "succeeded"
  | "paid"
  | "failed"
  | "cancelled";

export type FundingModeName = "keepWhatYouRaise" | "allOrNothing";
export type AuctionModeName = "wheelElimination" | "wheelInstant" | "topWins";

export type MediaRef = {
  key: string;
  url: string;
  kind: "image" | "video";
  width?: number;
  height?: number;
};

/** Off-chain part of a post. Its SHA-256 (see `hashContent`) is stored on-chain. */
export type PostContent = {
  description: string;
  media: MediaRef[];
};

export type AuthorDto = {
  wallet: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
};

export type AuctionOptionDto = {
  label: string;
  amount: string;
  backers: number;
};

export type AuctionDto = {
  mode: AuctionModeName;
  allowViewerOptions: boolean;
  minContribution: string;
  newOptionMin: string;
  options: AuctionOptionDto[];
  settledTs: number;
  /** Hex of the 32-byte VRF output; all zeroes until settled (and for "top wins"). */
  randomness: string;
  /** 255 until settled. */
  winnerIndex: number;
  eliminationOrder: number[];
};

export type PostDto = {
  address: string;
  creator: string;
  id: string;
  kind: PostKindName;
  /** Status after applying time-based transitions that are due (what the program would see). */
  status: PostStatusName;
  /** Status as currently stored in the account. */
  storedStatus: PostStatusName;
  fundingMode: FundingModeName;
  goalAmount: string;
  raisedAmount: string;
  claimedAmount: string;
  refundedAmount: string;
  supporterCount: number;
  createdTs: number;
  deadlineTs: number;
  title: string;
  contentHash: string;

  bondAmount: string;
  deliverByTs: number;
  reviewSecs: number;
  reviewDeadlineTs: number;
  proofHash: string;
  proofTs: number;
  approveAmount: string;
  disputedBy: string | null;
  disputeTs: number;
  bondSlashed: boolean;
  bondReturned: boolean;
  /** First randomness request: refunds open a grace period after it if no answer comes. */
  spinRequestedTs: number;
  /** Latest randomness request: the creator may ask again a little after it. */
  lastSpinTs: number;

  auction?: AuctionDto;
  content?: PostContent;
  author: AuthorDto;
  likes: number;
  comments: number;
  /** In feed pages for a signed-in viewer: whether that wallet liked the post. */
  liked?: boolean;
  /** In feed pages for a signed-in viewer: whether that wallet saved the post. */
  saved?: boolean;
};

/** One page of the feed. `nextCursor` is opaque; `null` means there is nothing after it. */
export type FeedPageDto = {
  posts: PostDto[];
  nextCursor: string | null;
};

export type ProfileDto = AuthorDto & {
  bio: string | null;
  links: string[];
  /** Whether the on-chain profile (and therefore the username) exists. */
  onChain: boolean;
  createdTs: number;
  postCount: number;
  totalReceived: string;
  totalTips: string;
  asksFunded: number;
  promisesKept: number;
  promisesBroken: number;
  auctionsHeld: number;
  followers: number;
  following: number;
  /** The owner closed the account: off-chain data deleted, hidden from the feed and search. */
  closed: boolean;
};

/** A person in search results: who they are, a line about them, and how many follow them. */
export type PersonDto = AuthorDto & {
  bio: string | null;
  onChain: boolean;
  followers: number;
};

export type SupporterDto = {
  wallet: string;
  amount: string;
  author: AuthorDto;
};

export type CommentDto = {
  id: string;
  post: string;
  body: string;
  createdAt: string;
  author: AuthorDto;
};

export type StoryAccess = "public" | "followers" | "supporters" | "post_donors";

export type StoryDto = {
  id: string;
  creator: string;
  kind: "image" | "video" | "text";
  access: StoryAccess;
  /** Minimum lifetime support (base units) for `supporters` stories. */
  minSupport: string;
  /** Post the viewer must have backed, for `post_donors` stories. */
  post: string | null;
  createdAt: string;
  expiresAt: string;
  /** Whether the current viewer may open it. Locked stories carry only the preview. */
  unlocked: boolean;
  /** Tiny blurred image (data URL) for locked visual stories. */
  preview: string | null;
  /** Present only when unlocked. */
  mediaUrl: string | null;
  /**
   * Text of a text story; for a picture or video made in the editor, the words on it (what a
   * screen reader announces). Present only when unlocked.
   */
  body: string | null;
  /** Stickers, and for a video every layer and its framing. Present only when unlocked. */
  overlay: StoryOverlay | null;
  background: string | null;
  seen: boolean;
};

export type StoryTrayItem = {
  author: AuthorDto;
  count: number;
  hasUnseen: boolean;
  hasLocked: boolean;
};

/** "Your activity": what the signed-in wallet did off-chain. */
export type ActivityDto = {
  comments: { id: string; post: string; postTitle: string | null; body: string; createdAt: string }[];
  likes: { post: string; postTitle: string | null; createdAt: string }[];
  following: (AuthorDto & { since: string })[];
  stories: {
    id: string;
    kind: "image" | "video" | "text";
    access: StoryAccess;
    createdAt: string;
    expiresAt: string;
  }[];
};

/** One movement of money by the signed-in wallet, read from a confirmed transaction. */
export type MoneyEntryDto = {
  signature: string;
  /** Unix seconds; 0 when unknown. */
  blockTime: number;
  kind: "contribution" | "tip" | "refund" | "claim";
  /** Base units. A refund includes a share of a slashed bond; a claim a returned bond. */
  amount: string;
  post: string | null;
  postTitle: string | null;
  /** Who the money went to (contribution, tip) or came from (refund: the post's creator). */
  counterparty: AuthorDto | null;
};

export type SessionDto = {
  wallet: string | null;
};

export type ApiError = {
  error: string;
};
