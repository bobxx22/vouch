import {
  ARBITER_TIMEOUT_SECS,
  AUCTION_GRACE_SECS,
  FundingMode,
  type Post,
  PostKind,
  PostStatus,
} from "@/generated/vouch";

/**
 * Mirror of `Post::sync` in `programs/vouch/src/state/post.rs`.
 *
 * The program applies time-based transitions lazily: the stored status only changes when an
 * instruction touches the post. To show the truth for posts nobody has touched since a deadline
 * passed, the app evaluates the same rules against the current time.
 */

export type PostState = Pick<
  Post,
  | "kind"
  | "status"
  | "fundingMode"
  | "goalAmount"
  | "raisedAmount"
  | "claimedAmount"
  | "refundedAmount"
  | "deadlineTs"
  | "bondAmount"
  | "deliverByTs"
  | "reviewSecs"
  | "reviewDeadlineTs"
  | "proofTs"
  | "approveAmount"
  | "disputeTs"
  | "bondSlashed"
  | "bondReturned"
  | "spinRequestedTs"
>;

export type EffectiveState = {
  status: PostStatus;
  /** True once supporters are owed the bond on top of their refund. */
  bondSlashed: boolean;
};

function reviewPassed(post: PostState, now: bigint): boolean {
  if (now >= post.reviewDeadlineTs) return true;
  if (post.raisedAmount === 0n) return false;
  if (post.approveAmount >= post.raisedAmount) return true;
  const majority = post.approveAmount * 2n > post.raisedAmount;
  const challengeEnd = post.proofTs + post.reviewSecs / 2n;
  return majority && now >= challengeEnd;
}

function nextState(post: PostState, state: EffectiveState, now: bigint): EffectiveState {
  const { status } = state;
  const goalReached = post.raisedAmount >= post.goalAmount;

  if (post.kind === PostKind.Ask && status === PostStatus.Active && now >= post.deadlineTs) {
    if (post.fundingMode === FundingMode.KeepWhatYouRaise || goalReached) {
      return { ...state, status: PostStatus.Succeeded };
    }
    return { ...state, status: PostStatus.Failed };
  }

  if (post.kind === PostKind.Promise) {
    if (status === PostStatus.Active && now >= post.deadlineTs) {
      return { ...state, status: goalReached ? PostStatus.Delivering : PostStatus.Failed };
    }
    if (status === PostStatus.Delivering && now > post.deliverByTs) {
      return { status: PostStatus.Failed, bondSlashed: true };
    }
    if (status === PostStatus.InReview && reviewPassed(post, now)) {
      return { ...state, status: PostStatus.Succeeded };
    }
    if (status === PostStatus.Disputed && now >= post.disputeTs + ARBITER_TIMEOUT_SECS) {
      return { ...state, status: PostStatus.Failed };
    }
  }

  if (post.kind === PostKind.Auction) {
    if (status === PostStatus.Active && now >= post.deadlineTs + AUCTION_GRACE_SECS) {
      return { ...state, status: PostStatus.Failed };
    }
    if (status === PostStatus.Spinning && now >= post.spinRequestedTs + AUCTION_GRACE_SECS) {
      return { ...state, status: PostStatus.Failed };
    }
  }

  return state;
}

/** Status the program would see if an instruction touched the post right now. */
export function effectiveState(post: PostState, nowSeconds: bigint | number): EffectiveState {
  const now = BigInt(Math.floor(Number(nowSeconds)));
  let state: EffectiveState = { status: post.status, bondSlashed: post.bondSlashed };
  // A promise can move through two states at once (funding closed, then delivery missed).
  for (let i = 0; i < 4; i++) {
    const next = nextState(post, state, now);
    if (next.status === state.status) break;
    state = next;
  }
  return state;
}

export function effectiveStatus(post: PostState, nowSeconds: bigint | number): PostStatus {
  return effectiveState(post, nowSeconds).status;
}

/** Tokens the creator could claim right now (bond excluded). */
export function claimableAmount(post: PostState): bigint {
  const remaining = post.raisedAmount - post.claimedAmount - post.refundedAmount;
  return remaining > 0n ? remaining : 0n;
}

export function isRefundable(status: PostStatus): boolean {
  return status === PostStatus.Failed || status === PostStatus.Cancelled;
}

/** Whether a contribution would be accepted right now. */
export function acceptsContributions(post: PostState, nowSeconds: bigint | number): boolean {
  const now = BigInt(Math.floor(Number(nowSeconds)));
  return effectiveStatus(post, now) === PostStatus.Active && now < post.deadlineTs;
}

/** Bond share a supporter gets on top of a refund of `contribution`. */
export function bondShare(post: PostState, state: EffectiveState, contribution: bigint): bigint {
  if (!state.bondSlashed || post.raisedAmount === 0n) return 0n;
  return (post.bondAmount * contribution) / post.raisedAmount;
}
