import { LOCALE_TAGS, type Locale } from "@/lib/i18n";
import { USDC_DECIMALS } from "@/lib/solana/deployment";

import { getLocale, getT } from "./i18n";
import { aliasOf, isStreamer, MASK, type Role } from "./streamer";

/**
 * Formatting helpers. Amounts are bigint base units end to end; floats only appear at the
 * very last step, for display.
 *
 * Numbers, dates and durations follow the language on screen (`getLocale`). A component that
 * calls these while rendering must also call `useT()` or `useLocale()`, which is what makes
 * it render again when the language changes; nearly all do already, for their text.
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

/**
 * What an amount field keeps of what was typed: digits and one kind of decimal separator.
 * A comma becomes a point, because many keyboards (and every Russian numeric keypad) offer
 * only the comma, and dropping it would silently turn "12,5" into 125.
 */
export function cleanAmountInput(value: string): string {
  return value.replace(/,/g, ".").replace(/[^\d.]/g, "");
}

export function usdToNumber(base: bigint | string): number {
  return Number(BigInt(base)) / Number(UNIT);
}

type Formats = { whole: Intl.NumberFormat; cents: Intl.NumberFormat; compact: Intl.NumberFormat };

const formatsByLocale = new Map<Locale, Formats>();

function formats(): Formats {
  const locale = getLocale();
  let entry = formatsByLocale.get(locale);
  if (!entry) {
    const tag = LOCALE_TAGS[locale];
    entry = {
      whole: new Intl.NumberFormat(tag, { maximumFractionDigits: 0 }),
      cents: new Intl.NumberFormat(tag, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      compact: new Intl.NumberFormat(tag, { notation: "compact", maximumFractionDigits: 1 }),
    };
    formatsByLocale.set(locale, entry);
  }
  return entry;
}

/**
 * "$1,250", "$12.50", or "$1.2K" with `compact`. Cents only show when there are any.
 * The dollar sign stays in front in every language (in Russian: "$1 250", "$12,50",
 * "$1,2 тыс."), which is how dollar amounts are written in the products people know and
 * keeps the figures as short as the layouts were drawn for.
 */
export function formatUsd(base: bigint | string, options: { compact?: boolean } = {}): string {
  // Streamer mode: an amount could be matched to a transaction, so none is shown.
  if (isStreamer()) return `$${MASK}`;
  const value = BigInt(base);
  const number = usdToNumber(value);
  const { whole, cents, compact } = formats();
  if (options.compact && number >= 10_000) return `$${compact.format(number)}`;
  const hasCents = value % UNIT !== 0n;
  return `$${(hasCents ? cents : whole).format(number)}`;
}

/** "1,284" up to a hundred thousand, then "1.3M": for counters next to an icon or a label. */
export function formatCount(value: number): string {
  const { whole, compact } = formats();
  return value >= 100_000 ? compact.format(value) : whole.format(value);
}

/** A plain decimal in the language's notation: "0.0096" or "0,0096". */
export function formatNumber(value: number, maximumFractionDigits = 4): string {
  return value.toLocaleString(LOCALE_TAGS[getLocale()], { maximumFractionDigits });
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
  if (isStreamer()) return MASK;
  const value = Number(BigInt(lamports)) / 1e9;
  return formatNumber(value, value < 1 ? 4 : 2);
}

/** `7xKX…9fQ2` */
export function shortAddress(value: string, edge = 4): string {
  if (isStreamer()) return MASK;
  return value.length <= edge * 2 + 1 ? value : `${value.slice(0, edge)}…${value.slice(-edge)}`;
}

/** "@nova", or a short address. In streamer mode a stand-in: "You", "Creator #2" (see `role`). */
export function handleOf(author: { username: string | null; wallet: string }, role?: Role): string {
  if (isStreamer()) return aliasOf(author.wallet, role);
  return author.username ? `@${author.username}` : shortAddress(author.wallet);
}

export function nameOf(
  author: {
    displayName: string | null;
    username: string | null;
    wallet: string;
  },
  role?: Role,
): string {
  if (isStreamer()) return aliasOf(author.wallet, role);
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
  const t = getT();
  const seconds = targetTs - nowTs;
  if (seconds <= 0) return { label: t.common.ended, ended: true, urgent: false, seconds: 0 };
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  let label: string;
  if (days > 0) label = t.time.daysHours(days, hours);
  else if (hours > 0) label = t.time.hoursMinutes(hours, minutes);
  else if (minutes > 0) label = t.time.minutesSeconds(minutes, seconds % 60);
  else label = t.time.seconds(seconds);
  return { label, ended: false, urgent: seconds < 3_600, seconds };
}

/** "just now", "5m ago", "3h ago", "2d ago", or a date. */
export function timeAgo(value: string | number | Date): string {
  const t = getT();
  const then = typeof value === "number" ? value * 1000 : new Date(value).getTime();
  const seconds = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (seconds < 45) return t.time.justNow;
  if (seconds < 3_600) return t.time.minutesAgo(Math.floor(seconds / 60));
  if (seconds < 86_400) return t.time.hoursAgo(Math.floor(seconds / 3_600));
  if (seconds < 7 * 86_400) return t.time.daysAgo(Math.floor(seconds / 86_400));
  return new Date(then).toLocaleDateString(LOCALE_TAGS[getLocale()], {
    month: "short",
    day: "numeric",
  });
}

export function formatDateTime(ts: number): string {
  return new Date(ts * 1000).toLocaleString(LOCALE_TAGS[getLocale()], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

const SPAN_UNITS = [
  [86_400, "day"],
  [3_600, "hour"],
  [60, "minute"],
] as const;

/** "2 minutes", "1 hour", "3 days": a time window in words, rounded down to its largest unit. */
export function formatSpan(seconds: number): string {
  const t = getT();
  for (const [size, unit] of SPAN_UNITS) {
    if (seconds >= size) return t.time.span(Math.floor(seconds / size), unit);
  }
  return t.time.span(Math.max(Math.floor(seconds), 0), "second");
}

/** The same window for a chip: "3 min", "1 hour", "7 days". */
export function formatSpanShort(seconds: number): string {
  const t = getT();
  for (const [size, unit] of SPAN_UNITS) {
    if (seconds >= size) return t.time.chip(Math.floor(seconds / size), unit);
  }
  return t.time.chip(0, "minute");
}
