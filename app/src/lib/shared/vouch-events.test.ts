import { address, getBase64Decoder } from "@solana/kit";
import { describe, expect, it } from "vitest";

import { getContributedEventEncoder, getTippedEventEncoder } from "@/generated/vouch";

import { eventsFromLogs } from "./vouch-events";

const PROGRAM = "BtDABTrFMY6h2XjnbdcLVLfmTBM9CrCs8Hw6T6L4iCtk";
const OTHER = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const POST = address("B7JnUxb7GVS7sMiquKEyg1RYXrDpU18yPUZSwjCSkZYL");
const CREATOR = address("3GZTYhmJqN57rb9GfHFsmnkXPdJZynHae7xue6y4cngU");
const SUPPORTER = address("ESezs8zSLVbvQXgw7wmBg22B2WMdydi7985S26sQV4fm");

const base64 = getBase64Decoder();

const contributed = base64.decode(
  getContributedEventEncoder().encode({
    post: POST,
    creator: CREATOR,
    supporter: SUPPORTER,
    amount: 5_000_000n,
    optionIndex: 255,
    raisedAmount: 12_000_000n,
  }),
);
const tipped = base64.decode(
  getTippedEventEncoder().encode({
    creator: CREATOR,
    supporter: SUPPORTER,
    amount: 2_500_000n,
    totalAmount: 7_500_000n,
  }),
);

describe("eventsFromLogs", () => {
  it("decodes the events the program emitted", () => {
    const events = eventsFromLogs(
      [
        `Program ${PROGRAM} invoke [1]`,
        "Program log: Instruction: SupporterContribute",
        `Program ${OTHER} invoke [2]`,
        "Program log: Instruction: TransferChecked",
        `Program ${OTHER} success`,
        `Program data: ${contributed}`,
        `Program ${PROGRAM} consumed 41000 of 200000 compute units`,
        `Program ${PROGRAM} success`,
      ],
      PROGRAM,
    );
    expect(events).toEqual([
      {
        kind: "contributed",
        post: POST,
        creator: CREATOR,
        supporter: SUPPORTER,
        amount: 5_000_000n,
        optionIndex: 255,
      },
    ]);
  });

  it("ignores the same bytes printed by another program", () => {
    const events = eventsFromLogs(
      [
        `Program ${OTHER} invoke [1]`,
        `Program data: ${tipped}`,
        `Program ${OTHER} success`,
        `Program ${PROGRAM} invoke [1]`,
        `Program ${OTHER} invoke [2]`,
        // Printed while the other program runs inside ours: still not ours.
        `Program data: ${contributed}`,
        `Program ${OTHER} success`,
        `Program ${PROGRAM} success`,
      ],
      PROGRAM,
    );
    expect(events).toEqual([]);
  });

  it("reads several instructions and skips data it does not know", () => {
    const events = eventsFromLogs(
      [
        `Program ${PROGRAM} invoke [1]`,
        "Program data: AAAAAAAAAAA=",
        "Program data: not base64 at all!",
        `Program data: ${tipped}`,
        `Program ${PROGRAM} success`,
        `Program ${PROGRAM} invoke [1]`,
        `Program data: ${contributed}`,
        `Program ${PROGRAM} failed: custom program error: 0x1777`,
      ],
      PROGRAM,
    );
    expect(events.map((event) => event.kind)).toEqual(["tipped", "contributed"]);
    expect(events[0]).toMatchObject({ amount: 2_500_000n, creator: CREATOR });
  });
});
