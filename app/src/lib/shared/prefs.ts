/**
 * Preferences that belong to a browser, not to a wallet: how the app is laid out on this
 * screen. They live in one JSON value in localStorage and never reach the server.
 *
 * This module has no browser or React imports, so the root layout (a server component) can
 * build the start-up script from the same table the client store validates against.
 */

export const PREFS_KEY = "vouch.prefs";

/** Every preference with its allowed values. The first value is the default. */
export const PREF_CHOICES = {
  /** Left rail on wide screens: full labels, or icons only. */
  sidebar: ["expanded", "collapsed"],
  /** Reduced motion: follow the system setting, or force it on ("reduce") or off ("full"). */
  motion: ["system", "reduce", "full"],
  /**
   * How the feed is shown: full cards one after another ("list"), compact rows with a
   * thumbnail ("compact"), or a grid. The swipe deck of the first version is gone; a saved
   * "swipe" falls back to the cards. It replaced `feed`, whose saved "grid" is carried over.
   */
  feedView: ["list", "compact", "grid"],
  /** Ticks and the landing sound of the auction wheel. */
  sound: ["on", "off"],
  /** Language of the interface. Dictionaries live in `lib/i18n`. */
  locale: ["en", "ru"],
  /** Surfaces: the near-black stage, or the same palette a step lighter. */
  theme: ["dark", "dimmed"],
  /** Streamer mode: hide everything that identifies an account (see lib/client/streamer.ts). */
  streamer: ["off", "on"],
  /** Corner of the window the floating wallet control is docked to, on wide screens. */
  dock: ["top-right", "top-left", "bottom-right", "bottom-left"],
} as const;

export type Prefs = {
  -readonly [K in keyof typeof PREF_CHOICES]: (typeof PREF_CHOICES)[K][number];
};

type PrefKey = keyof Prefs;

const PREF_KEYS = Object.keys(PREF_CHOICES) as PrefKey[];

export const DEFAULT_PREFS: Prefs = Object.fromEntries(
  PREF_KEYS.map((key) => [key, PREF_CHOICES[key][0]]),
) as Prefs;

/**
 * Preferences that CSS has to see. Each one is mirrored on `<html>` as `data-<key>`, and
 * only while it differs from the default, so the markup the server sends is always valid
 * for someone who never changed anything.
 */
export const MIRRORED_PREFS = ["sidebar", "motion", "theme", "streamer", "dock"] as const satisfies readonly PrefKey[];

/** What the tab title and the link-preview tags say while streamer mode is on. */
export const STREAMER_TITLE = "Vouch";

/** Reads a stored value. Anything unknown, outdated or corrupt falls back to the default. */
export function parsePrefs(raw: string | null | undefined): Prefs {
  let stored: unknown;
  try {
    stored = raw ? JSON.parse(raw) : undefined;
  } catch {
    stored = undefined;
  }
  const source = stored && typeof stored === "object" ? { ...(stored as Record<string, unknown>) } : {};
  // The swipe deck used to be the default and was saved along with any other choice, so only
  // an explicit grid says something about the person; it keeps its place in the new setting.
  // (The deck itself is gone: a saved "swipe" is no longer a valid view and reads as cards.)
  if (!Object.hasOwn(source, "feedView") && source.feed === "grid") source.feedView = "grid";
  const prefs = { ...DEFAULT_PREFS } as Record<PrefKey, unknown>;
  for (const key of PREF_KEYS) {
    const value = Object.hasOwn(source, key) ? source[key] : undefined;
    if ((PREF_CHOICES[key] as readonly unknown[]).includes(value)) prefs[key] = value;
  }
  return prefs as Prefs;
}

/**
 * Source of the script that runs in the document head, before the first paint.
 *
 * The page is prerendered without knowing the visitor, so the saved layout can only be
 * applied in the browser. Doing it here, ahead of the first frame, means a collapsed rail
 * is collapsed from the start instead of snapping shut after the app has loaded.
 * A stored value is only ever copied into an attribute when it is on the allow-list.
 *
 * The language is special: its text is rendered by React, in English on the server. For a
 * visitor who chose another language the script marks the page as pending, which CSS turns
 * into "not visible yet", and the app lifts the mark once the dictionary is in place. The
 * timer is the safety net: whatever happens to the app's scripts, the page shows up.
 */
export const LOCALE_REVEAL_TIMEOUT_MS = 4000;

export function prefsBootScript(): string {
  const mirrored = Object.fromEntries(MIRRORED_PREFS.map((key) => [key, PREF_CHOICES[key]]));
  return (
    `(function(){try{var p=JSON.parse(localStorage.getItem(${JSON.stringify(PREFS_KEY)})||"{}"),` +
    `m=${JSON.stringify(mirrored)},l=${JSON.stringify(PREF_CHOICES.locale)},d=document.documentElement;` +
    `for(var k in m)if(m[k].indexOf(p[k])>0)d.setAttribute("data-"+k,p[k]);` +
    `if(l.indexOf(p.locale)>0){d.lang=p.locale;d.setAttribute("data-i18n","pending");` +
    `setTimeout(function(){d.removeAttribute("data-i18n")},${LOCALE_REVEAL_TIMEOUT_MS})}` +
    streamerBootScript() +
    `}catch(e){}})()`
  );
}

/**
 * Streamer mode before the first paint: the page stays hidden until the app has switched
 * masking on (CSS keys on `data-streamer-ready`), and the tab title and link-preview tags,
 * which the server fills with the name of a profile or post, are made neutral as soon as they
 * appear, also when they are streamed in later. The timer is the same safety net as for the
 * language; it is safe here because nothing personal is rendered without the app.
 */
function streamerBootScript(): string {
  const title = JSON.stringify(STREAMER_TITLE);
  return (
    `if(p.streamer==="on"){` +
    `var n=function(){if(d.getAttribute("data-streamer")!=="on")return;` +
    `if(document.title!==${title})document.title=${title};` +
    `var t=document.querySelectorAll('meta[property^="og:"],meta[name^="twitter:"],meta[name="description"]');` +
    `for(var i=0;i<t.length;i++)if(t[i].getAttribute("content")!==${title})t[i].setAttribute("content",${title})};` +
    `n();new MutationObserver(n).observe(d,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["content"]});` +
    `setTimeout(function(){d.setAttribute("data-streamer-ready","")},${LOCALE_REVEAL_TIMEOUT_MS})}`
  );
}
