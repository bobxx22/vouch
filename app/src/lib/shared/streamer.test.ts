import { describe, expect, it } from "vitest";

import { findLeaks, isPseudonymTarget, maskText, splitHash } from "./streamer";

const WALLET = "HQgN6cXPd7zmyKWhBSD5KBn3kwFq8BEbWeX2EpD5YeiA";
const PROGRAM = "BtDABTrFMY6h2XjnbdcLVLfmTBM9CrCs8Hw6T6L4iCtk";
const NBSP = " ";

describe("maskText", () => {
  it("replaces addresses, @handles and amounts in free text", () => {
    expect(maskText(`Send to ${WALLET} or ask @nova_2 for the $1,250.50 bill`)).toBe(
      "Send to ••• or ask @••• for the $••• bill",
    );
  });

  it("knows amounts as Russian writes them", () => {
    expect(maskText(`Собрано $1${NBSP}250 из $1,2${NBSP}млрд`)).toBe("Собрано $••• из $•••");
    expect(maskText("Осталось 0,5 SOL")).toBe("Осталось ••• SOL");
  });

  it("leaves ordinary text alone", () => {
    const text = "Vet bill for my dog's surgery. 22% funded, e-mail me at home.";
    expect(maskText(text)).toBe(text);
    // An email address is not a @handle.
    expect(maskText("write to me@example.com")).toBe("write to me@example.com");
  });
});

describe("findLeaks", () => {
  it("finds what streamer mode must not show", () => {
    expect(findLeaks(`@nova paid $5 from ${WALLET}`).map((leak) => leak.kind).sort()).toEqual([
      "address",
      "amount",
      "handle",
    ]);
    expect(findLeaks("/u/nova").map((leak) => leak.kind)).toEqual(["profile-link"]);
    expect(findLeaks(`/p/${WALLET}`).map((leak) => leak.kind)).toContain("profile-link");
    expect(findLeaks("0.02 SOL for fees").map((leak) => leak.kind)).toEqual(["sol"]);
  });

  it("passes what is safe: masks, pseudonyms, public addresses, percentages", () => {
    expect(findLeaks("Creator #2 · $••• of $••• · 22%")).toEqual([]);
    expect(findLeaks("/s/a8F3kQ9zP2mX7vB1n")).toEqual([]);
    expect(findLeaks(`Program ${PROGRAM}`, [PROGRAM])).toEqual([]);
    expect(findLeaks("/u/me")).toEqual([]);
  });
});

describe("pseudonym targets", () => {
  it("are profile and post pages only", () => {
    expect(isPseudonymTarget("/u/nova")).toBe(true);
    expect(isPseudonymTarget(`/u/${WALLET}`)).toBe(true);
    expect(isPseudonymTarget(`/p/${WALLET}`)).toBe(true);
    for (const path of ["/", "/create", "/u/me", "/u/NOVA", "/u/nova?x=1", "/p/short", "/s/abc", "//evil.example/u/nova"]) {
      expect(isPseudonymTarget(path)).toBe(false);
    }
  });

  it("keep a fragment apart", () => {
    expect(splitHash(`/p/${WALLET}#comments`)).toEqual({ path: `/p/${WALLET}`, hash: "#comments" });
    expect(splitHash("/u/nova")).toEqual({ path: "/u/nova", hash: "" });
  });
});
