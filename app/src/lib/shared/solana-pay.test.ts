import { describe, expect, it } from "vitest";

import { linkOf, solanaPayUrl } from "./solana-pay";

describe("Solana Pay transaction requests", () => {
  it("percent-encodes the https link with its query", () => {
    const url = solanaPayUrl("https://vouch.example/api/actions/contribute/Post111", {
      amount: "5",
      option: "2",
    });
    expect(url).toBe(
      "solana:https%3A%2F%2Fvouch.example%2Fapi%2Factions%2Fcontribute%2FPost111%3Famount%3D5%26option%3D2",
    );
    expect(linkOf(url)).toBe("https://vouch.example/api/actions/contribute/Post111?amount=5&option=2");
  });

  it("refuses links that are not transaction requests", () => {
    expect(linkOf("solana:7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU?amount=1")).toBeNull();
    expect(linkOf("https://vouch.example")).toBeNull();
  });
});
