import { USDC_DECIMALS } from "@/lib/solana/deployment";

/**
 * Formatting helpers. Amounts are bigint base units end to end; floats only appear at the
 * very last step, for display.
 */

const UNIT = 10n ** BigInt(USDC_DECIMALS);

/** Parses user input like "12.5" into base units. Returns `null` when it is not a number. */
export function parseUsd(input: string): bigint | null {
  const clean = input.trim().replace(/[$,\s]/g, "");
  if (!/^\d*(\.\d*)?$/.test(clean) || clean === "" || clean === ".") return null;
  const [whole = "0", fraction = ""] = clean.split(".");
  const padded = (fraction + "0".repeat(USDC_DECIMALS)).slice(0, USDC_DECIMALS);
  return BigInt(whole || "0") * UNIT + BigInt(padded || "0");
}

export function usdToNumber(base: bigint | string): number {
  return Number(BigInt(base)) / Number(UNIT);
}

const wholeFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const centsFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const compactFormat = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/** "$1,250", "$12.50", or "$1.2K" with `compact`. Cents only show when there are any. */
export function formatUsd(base: bigint | string, options: { compact?: boolean } = {}): string {
  const value = BigInt(base);
  const number = usdToNumber(value);
  if (options.compact && number >= 10_000) return `$${compactFormat.format(number)}`;
  const hasCents = value % UNIT !== 0n;
  return `$${(hasCents ? centsFormat : wholeFormat).format(number)}`;
}

/** "1,284" up to a hundred thousand, then "1.3M": for counters next to an icon or a label. */
export function formatCount(value: number): string {
  return value >= 100_000 ? compactFormat.format(value) : wholeFormat.format(value);
}

/** Plain number for inputs: "12.5". */
export function usdInputValue(base: bigint | string): string {
  const value = BigInt(base);
  const whole = value / UNIT;
  const fraction = (value % UNIT).toString().padStart(USDC_DECIMALS, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

/** Share of the goal that is funded, 0..100+ (not capped). */
export function percentOf(raised: bigint | string, goal: bigint | string): number {
  const goalValue = BigInt(goal);
  if (goalValue === 0n) return 0;
  return Number((BigInt(raised) * 10_000n) / goalValue) / 100;
}

export function formatSol(lamports: bigint | string): string {
  const value = Number(BigInt(lamports)) / 1e9;
  return value.toLocaleString("en-US", { maximumFractionDigits: value < 1 ? 4 : 2 });
}

/** `7xKX…9fQ2` */
export function shortAddress(value: string, edge = 4): string {
  return value.length <= edge * 2 + 1 ? value : `${value.slice(0, edge)}…${value.slice(-edge)}`;
}

export function handleOf(author: { username: string | null; wallet: string }): string {
  return author.username ? `@${author.username}` : shortAddress(author.wallet);
}

export function nameOf(author: {
  displayName: string | null;
  username: string | null;
  wallet: string;
}): string {
  return author.displayName || (author.username ? `@${author.username}` : shortAddress(author.wallet));
}

export type TimeLeft = {
  /** "3d 4h", "12m", "45s", or "Ended". */
  label: string;
  ended: boolean;
  /** Less than an hour to go. */
  urgent: boolean;
  seconds: number;
};

export function timeLeft(targetTs: number, nowTs: number): TimeLeft {
  const seconds = targetTs - nowTs;
  if (seconds <= 0) return { label: "Ended", ended: true, urgent: false, seconds: 0 };
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  let label: string;
  if (days > 0) label = `${days}d ${hours}h`;
  else if (hours > 0) label = `${hours}h ${minutes}m`;
  else if (minutes > 0) label = `${minutes}m ${seconds % 60}s`;
  else label = `${seconds}s`;
  return { label, ended: false, urgent: seconds < 3_600, seconds };
}

/** "just now", "5m ago", "3h ago", "2d ago", or a date. */
export function timeAgo(value: string | number | Date): string {
  const then = typeof value === "number" ? value * 1000 : new Date(value).getTime();
  const seconds = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (seconds < 45) return "just now";
  if (seconds < 3_600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3_600)}h ago`;
  if (seconds < 7 * 86_400) return `${Math.floor(seconds / 86_400)}d ago`;
  return new Date(then).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function formatDateTime(ts: number): string {
  return new Date(ts * 1000).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
