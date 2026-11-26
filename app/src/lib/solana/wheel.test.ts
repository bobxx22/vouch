import { describe, expect, it } from "vitest";

import vectors from "./__fixtures__/wheel-vectors.json";
import { NO_WINNER, pickProbability, settleElimination, settleInstant, settleTop } from "./wheel";

type Vector = {
  amounts: string[];
  randomness: number[];
  eliminationOrder: number[];
  eliminationWinner: number;
  instantWinner: number;
  topWinner: number;
};

/**
 * The vectors are printed by the Rust implementation that runs on-chain
 * (`cargo test -p vouch --lib wheel::tests::print_vectors -- --nocapture --ignored`).
 * If the two implementations ever disagree, the "verified" badge in the UI would lie.
 */
describe("wheel math matches the on-chain implementation", () => {
  it.each((vectors as Vector[]).map((vector, index) => [index, vector] as const))(
    "vector %i",
    (_, vector) => {
      const amounts = vector.amounts.map(BigInt);
      const randomness = Uint8Array.from(vector.randomness);

      const elimination = settleElimination(amounts, randomness);
      expect(elimination.eliminationOrder).toEqual(vector.eliminationOrder);
      expect(elimination.winnerIndex).toBe(vector.eliminationWinner);

      expect(settleInstant(amounts, randomness).winnerIndex).toBe(vector.instantWinner);
      expect(settleTop(amounts).winnerIndex).toBe(vector.topWinner);
    },
  );
});

describe("wheel rounds", () => {
  const randomness = Uint8Array.from({ length: 32 }, (_, i) => (i * 7 + 3) % 256);

  it("records one round per knocked-out option", () => {
    const amounts = [5_000_000n, 0n, 20_000_000n, 1_000_000n];
    const outcome = settleElimination(amounts, randomness);
    expect(outcome.rounds).toHaveLength(2);
    expect(outcome.rounds.map((round) => round.picked)).toEqual(outcome.eliminationOrder);
    expect(outcome.rounds[0]!.candidates.map((candidate) => candidate.index)).toEqual([0, 2, 3]);
    for (const round of outcome.rounds) {
      expect(round.target).toBeLessThan(round.totalWeight);
    }
  });

  it("gives the smallest backing the biggest slice of the elimination wheel", () => {
    const outcome = settleElimination([1_000_000n, 9_000_000n], randomness);
    const [small, big] = outcome.rounds[0]!.candidates;
    const round = outcome.rounds[0]!;
    expect(pickProbability(small!, round)).toBeCloseTo(0.9, 3);
    expect(pickProbability(big!, round)).toBeCloseTo(0.1, 3);
  });

  it("has no winner when nothing is backed", () => {
    expect(settleElimination([0n, 0n], randomness).winnerIndex).toBe(NO_WINNER);
    expect(settleInstant([0n, 0n], randomness).winnerIndex).toBe(NO_WINNER);
    expect(settleTop([0n, 0n]).winnerIndex).toBe(NO_WINNER);
  });
});
