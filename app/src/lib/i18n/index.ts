import { PREF_CHOICES, type Prefs } from "@/lib/shared/prefs";

/**
 * Languages of the interface. The list itself lives with the other browser preferences
 * (`PREF_CHOICES.locale`, first entry is the default); a language is added by listing it
 * there and writing its dictionary next to `en.tsx`.
 */

export type Locale = Prefs["locale"];

export const LOCALES: readonly Locale[] = PREF_CHOICES.locale;
export const DEFAULT_LOCALE: Locale = PREF_CHOICES.locale[0];

/** Each language under its own name: a list of languages is never translated. */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  ru: "Русский",
};

/** Tags for number, date and plural formatting. */
export const LOCALE_TAGS: Record<Locale, string> = {
  en: "en-US",
  ru: "ru-RU",
};

export type { Dictionary } from "./en";
