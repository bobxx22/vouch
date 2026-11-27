import { ApiClientError } from "./api";
import { getT } from "./i18n";
import { MediaError } from "./media";

/**
 * Turns whatever a failed transaction throws into one sentence a person can act on:
 * what failed, why, and what to do next. No apologies, no raw logs.
 *
 * The sentences themselves are in the dictionaries (`errors`), program errors by their code.
 */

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

/**
 * The app's own API answers in English sentences. A translation maps them by their text, so
 * the server needs no idea of languages; a sentence it does not know is shown as written.
 */
export function translateServerMessage(message: string): string {
  const { server, serverPatterns } = getT().errors;
  if (Object.hasOwn(server, message)) return server[message]!;
  for (const entry of serverPatterns) {
    const match = entry.pattern.exec(message);
    if (match) return entry.text(...match.slice(1));
  }
  return message;
}

/** What the API said went wrong, or `fallback` for failures that never reached it. */
export function apiErrorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiClientError ? translateServerMessage(error.message) : fallback;
}

export function describeError(error: unknown): string {
  const t = getT().errors;
  // The app's own API already answers in a sentence meant for the person, and so do the
  // checks on a picked file.
  if (error instanceof ApiClientError) return translateServerMessage(error.message);
  if (error instanceof MediaError) return error.message;

  const text = collect(error);
  const lower = text.toLowerCase();

  if (/user rejected|rejected the request|user denied|cancelled|canceled|declined/.test(lower)) {
    return t.rejected;
  }

  const code = customCode(text);
  if (code !== undefined && t.program[code]) return t.program[code];

  // Checked before the generic "error 1": the System program reports a failed rent transfer
  // with the same code the Token program uses for a low token balance.
  if (/insufficient lamports|insufficient funds for rent|no record of a prior credit|insufficientfundsforfee/.test(lower)) {
    return t.noSol;
  }
  if (code === 1 || /insufficient funds/.test(lower)) {
    return t.noUsdc;
  }
  if (/blockhash not found|block height exceeded|expired/.test(lower)) {
    return t.expired;
  }
  if (/already in use/.test(lower)) {
    return t.alreadyExists;
  }
  if (/failed to fetch|networkerror|network request failed|429|too many requests/.test(lower)) {
    return t.network;
  }
  if (/wallet.*not.*connected|no wallet/.test(lower)) {
    return t.noWallet;
  }
  return t.generic;
}
