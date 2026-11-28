import { useEffect, useSyncExternalStore } from "react";

import { DEFAULT_LOCALE, type Dictionary, type Locale } from "@/lib/i18n";
import { en } from "@/lib/i18n/en";

import { getPrefs, setPref, usePrefs } from "./prefs";

/**
 * The language on screen.
 *
 * English ships with the app; other dictionaries are separate chunks that load when chosen,
 * so nobody downloads a language they do not read. The server always renders English (it
 * cannot know the visitor), and the saved language is switched in right after hydration. A
 * script in the document head keeps the page hidden for that moment, so a Russian reader
 * does not see English flash by (see `prefsBootScript`).
 */

const loaders: Record<Locale, () => Promise<Dictionary>> = {
  en: () => Promise.resolve(en),
  ru: () => import("@/lib/i18n/ru").then((module) => module.ru),
};

let active: { locale: Locale; dictionary: Dictionary } = { locale: DEFAULT_LOCALE, dictionary: en };
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Has every component that shows text render again, in the same language. Streamer mode uses
 * it: names and amounts are formatted by helpers that do not subscribe to anything, so the
 * components around them re-render by getting the dictionary anew.
 */
export function refreshText(): void {
  active = { locale: active.locale, dictionary: { ...active.dictionary } };
  listeners.forEach((listener) => listener());
}

/** The page may be shown again: the right language is in place (or could not be loaded). */
function reveal(): void {
  document.documentElement.removeAttribute("data-i18n");
}

let latestRequest = 0;

/**
 * Puts a language on screen: loads its dictionary, swaps it in and tells every subscribed
 * component. `useLocaleSync` calls this for the saved preference; `setLocale` is what the
 * language switch should call.
 */
export async function activateLocale(locale: Locale): Promise<void> {
  const request = ++latestRequest;
  const dictionary = await loaders[locale]();
  // A later choice was made while this one was loading.
  if (request !== latestRequest) return;
  if (active.locale !== locale) {
    active = { locale, dictionary };
    document.documentElement.lang = locale;
    listeners.forEach((listener) => listener());
  }
  reveal();
}

// Start fetching the saved language as soon as this module runs, well before React has
// finished hydrating and asks for it.
if (typeof window !== "undefined") {
  const saved = getPrefs().locale;
  if (saved !== DEFAULT_LOCALE) void loaders[saved]().catch(() => undefined);
}

/**
 * The dictionary of the language on screen. Calling it subscribes the component, so it
 * re-renders when the language changes.
 */
export function useT(): Dictionary {
  return useSyncExternalStore(
    subscribe,
    () => active.dictionary,
    () => en,
  );
}

/** The language on screen, for components that only format numbers or dates. */
export function useLocale(): Locale {
  return useSyncExternalStore(
    subscribe,
    () => active.locale,
    () => DEFAULT_LOCALE,
  );
}

/** For code outside rendering: event handlers, toasts, error messages, formatters. */
export function getT(): Dictionary {
  return active.dictionary;
}

export function getLocale(): Locale {
  return active.locale;
}

/**
 * Switches the language and remembers the choice. The dictionary is loaded first, so a
 * failed download leaves the current language in place and rejects.
 */
export async function setLocale(locale: Locale): Promise<void> {
  await loaders[locale]();
  setPref("locale", locale);
}

/**
 * Keeps the language in step with the saved preference: on start, after a change in
 * Settings, and when another tab changes it. Mount once, near the root.
 */
export function useLocaleSync(): void {
  const { locale } = usePrefs();
  useEffect(() => {
    // If the dictionary cannot be loaded, English stays and the page must not stay hidden.
    activateLocale(locale).catch(reveal);
  }, [locale]);
}
