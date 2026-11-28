import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { activateLocale, getT } from "@/lib/client/i18n";
import { translateServerMessage } from "@/lib/client/errors";
import {
  cleanAmountInput,
  formatCount,
  formatSpan,
  formatSpanShort,
  formatUsd,
  timeLeft,
} from "@/lib/client/format";
import { moneyRule } from "@/lib/client/posts";
import { LOCALE_REVEAL_TIMEOUT_MS, PREFS_KEY, prefsBootScript } from "@/lib/shared/prefs";
import { escrowRule } from "@/lib/shared/rules";
import type { PostDto } from "@/lib/shared/types";

import { en } from "./en";
import { DEFAULT_LOCALE, LOCALE_NAMES, LOCALES } from "./index";
import { ru } from "./ru";

/** `activateLocale` touches <html>; in these tests that is a plain object. */
const html = { lang: "en", removeAttribute: () => undefined };

beforeAll(() => {
  (globalThis as { document?: unknown }).document = { documentElement: html };
});

afterAll(async () => {
  await activateLocale("en");
  delete (globalThis as { document?: unknown }).document;
});

const NBSP = " ";

// ---------------------------------------------------------------------------
// The dictionaries
// ---------------------------------------------------------------------------

type Leaf = { path: string; value: unknown };

function leaves(node: unknown, prefix = ""): Leaf[] {
  if (node === null || typeof node !== "object" || node instanceof RegExp || Array.isArray(node)) {
    return [{ path: prefix, value: node }];
  }
  return Object.entries(node).flatMap(([key, value]) =>
    leaves(value, prefix ? `${prefix}.${key}` : key),
  );
}

describe("dictionaries", () => {
  it("lists every language under its own name", () => {
    expect(LOCALES).toEqual(["en", "ru"]);
    expect(DEFAULT_LOCALE).toBe("en");
    expect(LOCALE_NAMES).toEqual({ en: "English", ru: "Русский" });
  });

  it("have the same entries of the same kind", () => {
    // The type already enforces this; the check also covers optional and widened entries.
    const shape = (dictionary: unknown) =>
      leaves(dictionary)
        .filter((leaf) => !leaf.path.startsWith("errors.server"))
        .map((leaf) => `${leaf.path}: ${typeof leaf.value}`)
        .sort();
    expect(shape(ru)).toEqual(shape(en));
  });

  it("leave no English sentence untranslated", () => {
    // Words that are the same in both languages on purpose: names, units, a placeholder.
    const same = new Set([
      "common.explorer",
      "shareSheet.blink",
      "claim.placeholder",
      "editor.gradients.solana",
      "sidebar.links.github",
    ]);
    const english = new Map(leaves(en).map((leaf) => [leaf.path, leaf.value]));
    const untranslated = leaves(ru)
      .filter((leaf) => typeof leaf.value === "string" && !same.has(leaf.path))
      .filter((leaf) => english.get(leaf.path) === leaf.value)
      .map((leaf) => leaf.path);
    expect(untranslated).toEqual([]);
  });

  it("contain no stray Latin sentences in the Russian text", () => {
    // Product names, tickers, formats and code are fine; an English sentence is not.
    const allowed =
      /Vouch|Solana|Explorer|devnet|USDC|SOL|VRF|Blink|SHA-256|JSON|JPEG|PNG|WebP|GIF|MP4|WebM|Canvas|GitHub|Dev3pack Global Hackathon|MagicBlock|mainnet|upgrade authority|little-endian|yourname|a-z|example\.com|Shift|X\b/g;
    const suspicious = leaves(ru)
      .filter((leaf) => typeof leaf.value === "string" && !leaf.path.startsWith("errors.server"))
      .filter((leaf) => /[A-Za-z]{4,}/.test((leaf.value as string).replace(allowed, "")))
      .map((leaf) => `${leaf.path}: ${leaf.value as string}`);
    expect(suspicious).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Plurals and numbers
// ---------------------------------------------------------------------------

describe("Russian forms", () => {
  it("picks one of three plural forms", () => {
    expect([1, 2, 5, 11, 21, 22, 25, 101].map((count) => ru.profile.followers(count))).toEqual([
      "подписчик",
      "подписчика",
      "подписчиков",
      "подписчиков",
      "подписчик",
      "подписчика",
      "подписчиков",
      "подписчик",
    ]);
    expect(ru.auction.contributions(3)).toBe("3 взноса");
    expect(ru.time.span(1, "hour")).toBe("1 час");
    expect(ru.time.span(2, "minute")).toBe("2 минуты");
    expect(ru.time.span(30, "day")).toBe("30 дней");
    expect(ru.time.chip(3, "minute")).toBe("3 мин");
    expect(ru.time.chip(7, "day")).toBe("7 дней");
  });

  it("summarises a deletion, and says so when nothing was stored", () => {
    const nothing = {
      profile: false,
      comments: 0,
      likes: 0,
      following: 0,
      stories: 0,
      storyViews: 0,
      files: 0,
      blocks: 0,
    };
    expect(ru.settings.removed(nothing)).toBe("Удалять было нечего.");
    expect(ru.settings.removed({ ...nothing, profile: true, comments: 3, likes: 1, files: 5 })).toBe(
      "Удалено: данные профиля, 3 комментария, 1 лайк, 5 файлов.",
    );
    expect(en.settings.removed({ ...nothing, comments: 1, following: 2 })).toBe(
      "Removed: 1 comment, 2 follows.",
    );
  });
});

describe("formatting follows the language on screen", () => {
  it("writes English amounts as before", async () => {
    await activateLocale("en");
    expect(formatUsd(1_250_000_000n)).toBe("$1,250");
    expect(formatUsd(12_500_000n)).toBe("$12.50");
    expect(formatUsd(1_234_567_890_000_000n, { compact: true })).toBe("$1.2B");
    expect(formatCount(1284)).toBe("1,284");
    expect(timeLeft(1_000 + 3 * 86_400 + 4 * 3_600, 1_000).label).toBe("3d 4h");
    expect(timeLeft(10, 20).label).toBe("Ended");
    expect(formatSpan(120)).toBe("2 minutes");
    expect(formatSpanShort(3 * 86_400)).toBe("3 days");
  });

  it("keeps the dollar sign in front and uses Russian separators", async () => {
    await activateLocale("ru");
    expect(html.lang).toBe("ru");
    expect(formatUsd(1_250_000_000n)).toBe(`$1${NBSP}250`);
    expect(formatUsd(12_500_000n)).toBe("$12,50");
    expect(formatUsd(1_234_567_890_000_000n, { compact: true })).toBe(`$1,2${NBSP}млрд`);
    expect(formatCount(1284)).toBe(`1${NBSP}284`);
    expect(timeLeft(1_000 + 3 * 86_400 + 4 * 3_600, 1_000).label).toBe("3 д 4 ч");
    expect(timeLeft(10, 20).label).toBe("Завершено");
    expect(formatSpan(120)).toBe("2 минуты");
    expect(formatSpanShort(3 * 86_400)).toBe("3 дня");
    expect(getT()).toBe(ru);
  });

  it("reads a decimal comma as a decimal point in amount fields", () => {
    expect(cleanAmountInput("12,5")).toBe("12.5");
    expect(cleanAmountInput("$ 1 000,25 usdc")).toBe("1000.25");
    expect(cleanAmountInput("7.75")).toBe("7.75");
  });
});

// ---------------------------------------------------------------------------
// The money rule: one wording for the app and for Blinks
// ---------------------------------------------------------------------------

function post(overrides: Partial<PostDto>): PostDto {
  return {
    address: "Post1111111111111111111111111111111111111111",
    creator: "Creator111111111111111111111111111111111111",
    id: "0",
    kind: "ask",
    status: "active",
    storedStatus: "active",
    fundingMode: "allOrNothing",
    goalAmount: "1250500000",
    raisedAmount: "0",
    claimedAmount: "0",
    refundedAmount: "0",
    supporterCount: 0,
    createdTs: 0,
    deadlineTs: 0,
    title: "t",
    contentHash: "",
    bondAmount: "50000000",
    deliverByTs: 0,
    reviewSecs: 3 * 86_400,
    reviewDeadlineTs: 0,
    proofHash: "",
    proofTs: 0,
    approveAmount: "0",
    disputedBy: null,
    disputeTs: 0,
    bondSlashed: false,
    bondReturned: false,
    spinRequestedTs: 0,
    lastSpinTs: 0,
    author: {
      wallet: "Creator111111111111111111111111111111111111",
      username: "nova",
      displayName: null,
      avatarUrl: null,
    },
    likes: 0,
    comments: 0,
    ...overrides,
  };
}

describe("moneyRule", () => {
  const cases: Partial<PostDto>[] = [
    { kind: "ask", fundingMode: "allOrNothing" },
    { kind: "ask", fundingMode: "keepWhatYouRaise" },
    { kind: "promise", reviewSecs: 120 },
    { kind: "promise", reviewSecs: 3_600 },
    { kind: "auction" },
    // A creator without a username is named by a shortened address.
    {
      kind: "auction",
      author: { wallet: "Creator111111111111111111111111111111111111", username: null, displayName: null, avatarUrl: null },
    },
  ];

  it("says in English exactly what the Blink says", async () => {
    await activateLocale("en");
    for (const overrides of cases) {
      const entry = post(overrides);
      expect(moneyRule(en, entry)).toBe(escrowRule(entry));
    }
  });

  it("carries the same facts in Russian", async () => {
    await activateLocale("ru");
    expect(moneyRule(ru, post({ kind: "ask", fundingMode: "allOrNothing" }))).toContain(
      `$1${NBSP}250,50`,
    );
    const promise = moneyRule(ru, post({ kind: "promise" }));
    expect(promise).toContain("@nova");
    expect(promise).toContain("3 дня");
    expect(promise).toContain("$50");
    expect(moneyRule(ru, post({ kind: "auction" }))).toContain("не ставка");
  });
});

// ---------------------------------------------------------------------------
// Server sentences
// ---------------------------------------------------------------------------

function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const file = path.join(directory, name);
    if (statSync(file).isDirectory()) return sourceFiles(file);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [file] : [];
  });
}

describe("server messages", () => {
  const root = path.resolve(import.meta.dirname, "..", "..");
  const sources = [
    ...sourceFiles(path.join(root, "app", "api")),
    ...sourceFiles(path.join(root, "lib", "server")),
  ].map((file) => readFileSync(file, "utf8"));

  it("has a Russian sentence for everything the API can answer with", async () => {
    await activateLocale("ru");
    // Every `fail(status, "…")` and `fail(status, \`…\`)` in the route handlers and their helpers.
    const messages = sources.flatMap((source) =>
      [...source.matchAll(/\bfail\(\s*\d+,\s*(["`])((?:(?!\1).)*)\1/g)].map((match) => match[2]!),
    );
    expect(messages.length).toBeGreaterThan(25);

    const missing = messages.filter((message) => {
      // A template such as `Invalid ${what}.` is checked with a sample value in its place.
      const sample = message.replace(/\$\{[^}]*\}/g, "8");
      return translateServerMessage(sample) === sample;
    });
    expect(missing).toEqual([]);
  });

  it("translates the sentences that carry a value, and leaves unknown ones alone", async () => {
    await activateLocale("ru");
    expect(translateServerMessage("File is too large (max 8 MB).")).toBe(
      "Файл слишком большой (максимум 8 МБ).",
    );
    expect(translateServerMessage("Type @nova to confirm.")).toBe(
      "Введите @nova для подтверждения.",
    );
    expect(translateServerMessage("Sign in with your wallet first.")).toBe(
      "Сначала войдите через кошелёк.",
    );
    expect(translateServerMessage("Something nobody has seen before.")).toBe(
      "Something nobody has seen before.",
    );
    // A sentence must not be able to reach into the prototype of the lookup table.
    expect(translateServerMessage("constructor")).toBe("constructor");

    await activateLocale("en");
    expect(translateServerMessage("Sign in with your wallet first.")).toBe(
      "Sign in with your wallet first.",
    );
  });
});

// ---------------------------------------------------------------------------
// The start-up script
// ---------------------------------------------------------------------------

describe("prefsBootScript and the saved language", () => {
  function boot(stored: string | null) {
    const attributes: Record<string, string> = {};
    const removed: string[] = [];
    const timers: { run: () => void; ms: number }[] = [];
    const element = {
      lang: "en",
      setAttribute: (name: string, value: string) => void (attributes[name] = value),
      removeAttribute: (name: string) => {
        removed.push(name);
        delete attributes[name];
      },
    };
    vm.runInNewContext(prefsBootScript(), {
      localStorage: { getItem: (key: string) => (key === PREFS_KEY ? stored : null) },
      document: { documentElement: element },
      setTimeout: (run: () => void, ms: number) => timers.push({ run, ms }),
    });
    return { attributes, removed, timers, element };
  }

  it("does nothing for English, the language the page is rendered in", () => {
    const page = boot('{"locale":"en"}');
    expect(page.attributes).toEqual({});
    expect(page.element.lang).toBe("en");
    expect(page.timers).toEqual([]);
  });

  it("marks the page as pending for another language and always lifts the mark", () => {
    const page = boot('{"locale":"ru"}');
    expect(page.element.lang).toBe("ru");
    expect(page.attributes).toEqual({ "data-i18n": "pending" });
    expect(page.timers.map((timer) => timer.ms)).toEqual([LOCALE_REVEAL_TIMEOUT_MS]);
    page.timers[0]!.run();
    expect(page.attributes).toEqual({});
  });

  it("ignores a language it does not know", () => {
    const page = boot('{"locale":"xx"}');
    expect(page.attributes).toEqual({});
    expect(page.element.lang).toBe("en");
  });
});
