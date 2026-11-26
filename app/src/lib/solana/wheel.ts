import { sha256 } from "@noble/hashes/sha2.js";

/**
 * Wheel math: a byte-for-byte port of `programs/vouch/src/wheel.rs`.
 *
 * The program settles an auction from two public inputs: the amounts backing each option and
 * the 32-byte VRF output it stored. This module recomputes the same result in the browser, so
 * the UI can (a) animate every round exactly as it happened on-chain and (b) show a "verified"
 * check by comparing its own result with the one stored in the auction account.
 *
 * The app never produces an outcome of its own: without on-chain randomness there is nothing
 * to animate.
 */

/** `winner_index` of an auction that has no winner yet. */
export const NO_WINNER = 255;

/** Fixed-point scale of elimination weights: `weight = 2^60 / amount`. */
const WEIGHT_SCALE = 1n << 60n;

export type WheelCandidate = {
  /** Index of the option in the auction's `options`. */
  index: number;
  /** Weight of the option on this wheel (not the amount backing it). */
  weight: bigint;
};

export type WheelRound = {
  round: number;
  /** Options on the wheel during this round, in option order. */
  candidates: WheelCandidate[];
  totalWeight: bigint;
  /** The draw: uniform in `[0, totalWeight)`. Where the pointer stops. */
  target: bigint;
  /** Option the pointer landed on. */
  picked: number;
};

export type WheelOutcome = {
  /** Option indices in knock-out order (empty unless the mode is elimination). */
  eliminationOrder: number[];
  /** Winning option, or `NO_WINNER` when nothing was backed. */
  winnerIndex: number;
  /** Every spin, in order, with what was on the wheel and where the pointer stopped. */
  rounds: WheelRound[];
};

/** Uniform draw in `[0, total)` for a round: low 16 bytes of `sha256(randomness || round)`, little-endian. */
export function draw(randomness: Uint8Array, round: number, total: bigint): bigint {
  const input = new Uint8Array(randomness.length + 1);
  input.set(randomness, 0);
  input[randomness.length] = round;
  const hash = sha256(input);
  let low = 0n;
  for (let i = 15; i >= 0; i--) {
    low = (low << 8n) | BigInt(hash[i]!);
  }
  return low % total;
}

/** Weight of an option on the elimination wheel: inversely proportional to its backing. */
export function eliminationWeight(amount: bigint): bigint {
  return amount === 0n ? 0n : WEIGHT_SCALE / amount;
}

/** Position of the first candidate whose cumulative weight exceeds `target`. */
function pick(candidates: WheelCandidate[], target: bigint): number {
  let cumulative = 0n;
  for (let position = 0; position < candidates.length; position++) {
    cumulative += candidates[position]!.weight;
    if (target < cumulative) return position;
  }
  return Math.max(candidates.length - 1, 0);
}

/**
 * Elimination wheel: every round one option is knocked out with probability inversely
 * proportional to its backing; the last option standing wins. Unbacked options are not on the wheel.
 */
export function settleElimination(amounts: readonly bigint[], randomness: Uint8Array): WheelOutcome {
  let alive: WheelCandidate[] = amounts
    .map((amount, index) => ({ index, weight: eliminationWeight(amount), amount }))
    .filter((option) => option.amount > 0n)
    .map(({ index, weight }) => ({ index, weight }));

  const eliminationOrder: number[] = [];
  const rounds: WheelRound[] = [];
  let round = 0;
  while (alive.length > 1) {
    const totalWeight = alive.reduce((sum, candidate) => sum + candidate.weight, 0n);
    const target = totalWeight === 0n ? 0n : draw(randomness, round, totalWeight);
    const position = totalWeight === 0n ? 0 : pick(alive, target);
    const picked = alive[position]!.index;
    rounds.push({ round, candidates: alive, totalWeight, target, picked });
    eliminationOrder.push(picked);
    alive = alive.filter((_, i) => i !== position);
    round = Math.min(round + 1, 255);
  }

  return { eliminationOrder, winnerIndex: alive[0]?.index ?? NO_WINNER, rounds };
}

/** Single spin: an option wins with probability proportional to its backing. */
export function settleInstant(amounts: readonly bigint[], randomness: Uint8Array): WheelOutcome {
  const candidates: WheelCandidate[] = amounts
    .map((amount, index) => ({ index, weight: amount }))
    .filter((candidate) => candidate.weight > 0n);
  const totalWeight = candidates.reduce((sum, candidate) => sum + candidate.weight, 0n);
  if (totalWeight === 0n) {
    return { eliminationOrder: [], winnerIndex: NO_WINNER, rounds: [] };
  }
  const target = draw(randomness, 0, totalWeight);
  const picked = candidates[pick(candidates, target)]!.index;
  return {
    eliminationOrder: [],
    winnerIndex: picked,
    rounds: [{ round: 0, candidates, totalWeight, target, picked }],
  };
}

/** No randomness: the largest backing wins, ties go to the earliest option. */
export function settleTop(amounts: readonly bigint[]): WheelOutcome {
  let winnerIndex = NO_WINNER;
  let best = 0n;
  amounts.forEach((amount, index) => {
    if (amount > best) {
      best = amount;
      winnerIndex = index;
    }
  });
  return { eliminationOrder: [], winnerIndex, rounds: [] };
}

export function backedOptions(amounts: readonly bigint[]): number {
  return amounts.filter((amount) => amount > 0n).length;
}

/** Probability (0..1) that a candidate is picked in a round. Display only. */
export function pickProbability(candidate: WheelCandidate, round: Pick<WheelRound, "totalWeight">): number {
  if (round.totalWeight === 0n) return 0;
  // Scale before converting so that large weights keep their precision.
  return Number((candidate.weight * 1_000_000n) / round.totalWeight) / 1_000_000;
}
