import {
  address,
  appendTransactionMessageInstructions,
  type Blockhash,
  compileTransaction,
  createNoopSigner,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  type Instruction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
} from "@solana/kit";
import {
  getSetComputeUnitLimitInstruction,
  getSetComputeUnitPriceInstruction,
} from "@solana-program/compute-budget";
import { describe, expect, it } from "vitest";

import { AuctionMode, getCreatorAddOptionInstructionDataDecoder } from "@/generated/vouch";

import { createAuction } from "./actions";

/** The network refuses transactions above this size. */
const MAX_TRANSACTION_BYTES = 1232;

const creator = createNoopSigner(address("ESezs8zSLVbvQXgw7wmBg22B2WMdydi7985S26sQV4fm"));

/** Wire size of a transaction made of these instructions plus a compute budget, as a wallet sends it. */
function wireSize(instructions: Instruction[]): number {
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (tx) => setTransactionMessageFeePayerSigner(creator, tx),
    (tx) =>
      setTransactionMessageLifetimeUsingBlockhash(
        { blockhash: "11111111111111111111111111111111" as Blockhash, lastValidBlockHeight: 1n },
        tx,
      ),
    (tx) =>
      appendTransactionMessageInstructions(
        [
          getSetComputeUnitLimitInstruction({ units: 200_000 }),
          getSetComputeUnitPriceInstruction({ microLamports: 1n }),
          ...instructions,
        ],
        tx,
      ),
  );
  return Buffer.from(getBase64EncodedWireTransaction(compileTransaction(message)), "base64").length;
}

function labels(count: number, bytes: number): string[] {
  return Array.from({ length: count }, (_, index) =>
    `${String(index).padStart(2, "0")}${"x".repeat(bytes)}`.slice(0, bytes),
  );
}

async function build(options: string[], titleBytes: number) {
  return createAuction(creator, {
    postId: 7n,
    title: "t".repeat(titleBytes),
    contentHash: new Uint8Array(32),
    deadlineTs: 1_800_000_000n,
    mode: AuctionMode.WheelElimination,
    options,
    allowViewerOptions: true,
    minContribution: 1_000_000n,
    newOptionMin: 5_000_000n,
  });
}

/** Labels carried by `creator_add_option` instructions, in order. */
function addedLabels(instructions: Instruction[]): string[] {
  const decoder = getCreatorAddOptionInstructionDataDecoder();
  return instructions.map((instruction) => decoder.decode(instruction.data!).label);
}

describe("auction creation fits the transaction size limit", () => {
  it("keeps an ordinary auction in one transaction", async () => {
    const options = labels(16, 12);
    const built = await build(options, 40);
    expect(built.followUp).toEqual([]);
    expect(built.instructions).toHaveLength(1 + 8);
    expect(wireSize(built.instructions)).toBeLessThanOrEqual(MAX_TRANSACTION_BYTES);
  });

  it("moves the options that do not fit into a second transaction, in order", async () => {
    // The largest auction the program accepts: 16 options of 32 bytes and an 80-byte title.
    const options = labels(16, 32);
    const built = await build(options, 80);

    expect(wireSize(built.instructions)).toBeLessThanOrEqual(MAX_TRANSACTION_BYTES);
    expect(built.followUp).toHaveLength(1);
    expect(wireSize(built.followUp[0]!)).toBeLessThanOrEqual(MAX_TRANSACTION_BYTES);

    // Eight labels ride in the creation instruction; the rest follow one instruction each.
    const afterCreate = [...addedLabels(built.instructions.slice(1)), ...addedLabels(built.followUp[0]!)];
    expect(afterCreate).toEqual(options.slice(8));
  });

  it("stays under the limit for every label length", async () => {
    for (let bytes = 1; bytes <= 32; bytes++) {
      const built = await build(labels(16, bytes), 80);
      expect(wireSize(built.instructions), `${bytes}-byte labels`).toBeLessThanOrEqual(
        MAX_TRANSACTION_BYTES,
      );
      for (const instructions of built.followUp) {
        expect(wireSize(instructions)).toBeLessThanOrEqual(MAX_TRANSACTION_BYTES);
      }
    }
  });
});
