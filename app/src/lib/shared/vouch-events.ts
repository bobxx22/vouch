import { type Address, containsBytes, getBase64Encoder, type ReadonlyUint8Array } from "@solana/kit";

import {
  AUCTION_SETTLED_EVENT_DISCRIMINATOR,
  CLAIMED_EVENT_DISCRIMINATOR,
  CONTRIBUTED_EVENT_DISCRIMINATOR,
  DISPUTE_RESOLVED_EVENT_DISCRIMINATOR,
  getAuctionSettledEventDecoder,
  getClaimedEventDecoder,
  getContributedEventDecoder,
  getDisputeResolvedEventDecoder,
  getPromiseDisputedEventDecoder,
  getProofApprovedEventDecoder,
  getProofSubmittedEventDecoder,
  getRefundedEventDecoder,
  getSpinRequestedEventDecoder,
  getTippedEventDecoder,
  PROMISE_DISPUTED_EVENT_DISCRIMINATOR,
  PROOF_APPROVED_EVENT_DISCRIMINATOR,
  PROOF_SUBMITTED_EVENT_DISCRIMINATOR,
  REFUNDED_EVENT_DISCRIMINATOR,
  SPIN_REQUESTED_EVENT_DISCRIMINATOR,
  TIPPED_EVENT_DISCRIMINATOR,
} from "@/generated/vouch";

/**
 * The program's own events, read back from a transaction's logs.
 *
 * Anchor's `emit!` writes each event as `Program data: <base64>` (an 8-byte discriminator and
 * the Borsh-encoded fields). Any program can print such a line, so a line only counts when the
 * Vouch program is the one running at that moment: the log is walked as a call stack
 * (`invoke` pushes, `success` / `failed` pops) and only lines printed directly by our program
 * are decoded. A transaction that failed changed nothing, so its caller drops it entirely.
 *
 * No server or browser imports: the history, the notifications and the tests share it.
 */

export type VouchEvent =
  | {
      kind: "contributed";
      post: Address;
      creator: Address;
      supporter: Address;
      amount: bigint;
      optionIndex: number;
    }
  | { kind: "tipped"; creator: Address; supporter: Address; amount: bigint }
  | { kind: "refunded"; post: Address; supporter: Address; amount: bigint; bondShare: bigint }
  | { kind: "claimed"; post: Address; creator: Address; amount: bigint; bondReturned: bigint }
  | { kind: "proofSubmitted"; post: Address; reviewDeadlineTs: number }
  | { kind: "proofApproved"; post: Address; supporter: Address }
  | { kind: "promiseDisputed"; post: Address; supporter: Address }
  | { kind: "disputeResolved"; post: Address; creatorWins: boolean }
  | { kind: "spinRequested"; post: Address }
  | { kind: "auctionSettled"; post: Address; winnerIndex: number };

type Reader = (data: ReadonlyUint8Array) => VouchEvent;

const READERS: [ReadonlyUint8Array, Reader][] = [
  [
    CONTRIBUTED_EVENT_DISCRIMINATOR,
    (data) => {
      const event = getContributedEventDecoder().decode(data);
      return {
        kind: "contributed",
        post: event.post,
        creator: event.creator,
        supporter: event.supporter,
        amount: event.amount,
        optionIndex: event.optionIndex,
      };
    },
  ],
  [
    TIPPED_EVENT_DISCRIMINATOR,
    (data) => {
      const event = getTippedEventDecoder().decode(data);
      return { kind: "tipped", creator: event.creator, supporter: event.supporter, amount: event.amount };
    },
  ],
  [
    REFUNDED_EVENT_DISCRIMINATOR,
    (data) => {
      const event = getRefundedEventDecoder().decode(data);
      return {
        kind: "refunded",
        post: event.post,
        supporter: event.supporter,
        amount: event.amount,
        bondShare: event.bondShare,
      };
    },
  ],
  [
    CLAIMED_EVENT_DISCRIMINATOR,
    (data) => {
      const event = getClaimedEventDecoder().decode(data);
      return {
        kind: "claimed",
        post: event.post,
        creator: event.creator,
        amount: event.amount,
        bondReturned: event.bondReturned,
      };
    },
  ],
  [
    PROOF_SUBMITTED_EVENT_DISCRIMINATOR,
    (data) => {
      const event = getProofSubmittedEventDecoder().decode(data);
      return {
        kind: "proofSubmitted",
        post: event.post,
        reviewDeadlineTs: Number(event.reviewDeadlineTs),
      };
    },
  ],
  [
    PROOF_APPROVED_EVENT_DISCRIMINATOR,
    (data) => {
      const event = getProofApprovedEventDecoder().decode(data);
      return { kind: "proofApproved", post: event.post, supporter: event.supporter };
    },
  ],
  [
    PROMISE_DISPUTED_EVENT_DISCRIMINATOR,
    (data) => {
      const event = getPromiseDisputedEventDecoder().decode(data);
      return { kind: "promiseDisputed", post: event.post, supporter: event.supporter };
    },
  ],
  [
    DISPUTE_RESOLVED_EVENT_DISCRIMINATOR,
    (data) => {
      const event = getDisputeResolvedEventDecoder().decode(data);
      return { kind: "disputeResolved", post: event.post, creatorWins: event.creatorWins };
    },
  ],
  [
    SPIN_REQUESTED_EVENT_DISCRIMINATOR,
    (data) => ({ kind: "spinRequested", post: getSpinRequestedEventDecoder().decode(data).post }),
  ],
  [
    AUCTION_SETTLED_EVENT_DISCRIMINATOR,
    (data) => {
      const event = getAuctionSettledEventDecoder().decode(data);
      return { kind: "auctionSettled", post: event.post, winnerIndex: event.winnerIndex };
    },
  ],
];

const base64 = getBase64Encoder();

function decodeEvent(payload: string): VouchEvent | null {
  let bytes: ReadonlyUint8Array;
  try {
    bytes = base64.encode(payload);
  } catch {
    return null;
  }
  for (const [discriminator, read] of READERS) {
    if (!containsBytes(bytes, discriminator, 0)) continue;
    try {
      return read(bytes);
    } catch {
      return null;
    }
  }
  return null;
}

const INVOKE = /^Program (\S+) invoke \[\d+\]$/;
const LEAVE = /^Program (\S+) (?:success|failed: .*)$/;
const DATA = "Program data: ";

/** The Vouch events a transaction's logs carry, in order. */
export function eventsFromLogs(logs: readonly string[], programAddress: string): VouchEvent[] {
  const stack: string[] = [];
  const events: VouchEvent[] = [];
  for (const line of logs) {
    const invoke = INVOKE.exec(line);
    if (invoke) {
      stack.push(invoke[1]!);
      continue;
    }
    const leave = LEAVE.exec(line);
    if (leave) {
      // Pop back to the program that is leaving (a truncated log may have lost lines).
      const index = stack.lastIndexOf(leave[1]!);
      if (index >= 0) stack.length = index;
      continue;
    }
    if (line.startsWith(DATA) && stack.at(-1) === programAddress) {
      // `sol_log_data` prints several fields separated by spaces; `emit!` prints one.
      const event = decodeEvent(line.slice(DATA.length).split(" ")[0] ?? "");
      if (event) events.push(event);
    }
  }
  return events;
}
