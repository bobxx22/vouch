import { ApiClientError } from "./api";

/**
 * Turns whatever a failed transaction throws into one sentence a person can act on:
 * what failed, why, and what to do next. No apologies, no raw logs.
 */

/** Program errors by code (6000 + index in `programs/vouch/src/error.rs`). */
const PROGRAM_ERRORS: Record<number, string> = {
  6000: "Only the program's upgrade authority can set it up.",
  6001: "Only the admin can change the config.",
  6002: "Only the arbiter can rule on a dispute.",
  6003: "Only the creator of this post can do that.",
  6004: "The app is paused for new posts and contributions. Claims and refunds still work.",
  6005: "Usernames are 3-20 characters: a-z, 0-9 and underscore.",
  6006: "The title must be between 1 and 80 characters.",
  6007: "That amount is below the minimum.",
  6008: "Set a goal above zero.",
  6009: "Pick a deadline between one minute and 180 days from now.",
  6010: "The bond must be at least 10% of the goal.",
  6011: "The review period is out of range.",
  6012: "The delivery period is out of range.",
  6013: "That token account does not belong here.",
  6014: "That action does not apply to this kind of post.",
  6015: "This post is no longer open for contributions. Your funds didn't move.",
  6016: "The post changed state, so this action is not available right now. Refresh and check again.",
  6017: "You can't back your own post.",
  6018: "There is nothing to claim right now.",
  6019: "The goal has not been reached yet, so the escrow stays locked.",
  6020: "Refunds are not open for this post.",
  6021: "This post can no longer be cancelled.",
  6022: "This promise is not waiting for a proof.",
  6023: "This promise is not under review.",
  6024: "You already approved this proof.",
  6025: "Only supporters of this post can vote.",
  6026: "This promise is not disputed.",
  6027: "Add at least two options, or let viewers add their own.",
  6028: "An auction can have at most 16 options.",
  6029: "Option names must be between 1 and 32 characters.",
  6030: "There is already an option with that name.",
  6031: "That option does not exist. Someone may have added one at the same time: try again.",
  6032: "Pick an option to back.",
  6033: "Only auctions have options.",
  6034: "The creator does not accept new options from viewers.",
  6035: "That auction does not belong to this post.",
  6036: "At least two options need backing before the wheel can spin.",
  6037: "This auction is decided by the top option, not by the wheel.",
  6038: "This auction needs the wheel. Request a spin instead.",
  6039: "A spin was requested moments ago. Wait for the oracle before asking again.",
  6040: "The auction is not waiting for randomness.",
  6041: "The faucet is switched off.",
  6042: "This wallet used the faucet recently. Try again in a few minutes.",
  6043: "That amount is too large.",
};

function collect(error: unknown, depth = 0): string {
  if (!error || depth > 6) return "";
  if (typeof error === "string") return error;
  const parts: string[] = [];
  const record = error as Record<string, unknown>;
  if (typeof record.message === "string") parts.push(record.message);
  if (record.context) {
    try {
      parts.push(
        JSON.stringify(record.context, (_, value: unknown) =>
          typeof value === "bigint" ? value.toString() : value,
        ),
      );
    } catch {
      // Context that cannot be serialized carries nothing we can show anyway.
    }
  }
  if (record.cause) parts.push(collect(record.cause, depth + 1));
  return parts.join(" | ");
}

function customCode(text: string): number | undefined {
  const hex = /custom program error: 0x([0-9a-f]+)/i.exec(text);
  if (hex) return Number.parseInt(hex[1]!, 16);
  const decimal = /"?(?:Custom|code)"?\s*[:(]\s*(\d{4,5})\b/.exec(text);
  return decimal ? Number(decimal[1]) : undefined;
}

export function describeError(error: unknown): string {
  // The app's own API already answers in a sentence meant for the person.
  if (error instanceof ApiClientError) return error.message;

  const text = collect(error);
  const lower = text.toLowerCase();

  if (/user rejected|rejected the request|user denied|cancelled|canceled|declined/.test(lower)) {
    return "You cancelled the request in your wallet. Nothing was sent.";
  }

  const code = customCode(text);
  if (code !== undefined && PROGRAM_ERRORS[code]) return PROGRAM_ERRORS[code];

  // Checked before the generic "error 1": the System program reports a failed rent transfer
  // with the same code the Token program uses for a low token balance.
  if (/insufficient lamports|insufficient funds for rent|no record of a prior credit|insufficientfundsforfee/.test(lower)) {
    return "Not enough SOL for the network fee and account rent. The Faucet page tops you up for free.";
  }
  if (code === 1 || /insufficient funds/.test(lower)) {
    return "Not enough USDC in your wallet for this amount. Get test USDC on the Faucet page.";
  }
  if (/blockhash not found|block height exceeded|expired/.test(lower)) {
    return "The transaction expired before it was confirmed. Your funds didn't move. Try again.";
  }
  if (/already in use/.test(lower)) {
    return "That already exists. If you were picking a username, it is taken: try another one.";
  }
  if (/failed to fetch|networkerror|network request failed|429|too many requests/.test(lower)) {
    return "The network did not answer. Check your connection and try again.";
  }
  if (/wallet.*not.*connected|no wallet/.test(lower)) {
    return "Connect a wallet first.";
  }
  return "The transaction failed and nothing was charged. Try again in a moment.";
}
