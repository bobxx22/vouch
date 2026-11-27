import { useSyncExternalStore } from "react";

import {
  DEFAULT_PREFS,
  MIRRORED_PREFS,
  parsePrefs,
  type Prefs,
  PREFS_KEY,
} from "@/lib/shared/prefs";

/**
 * Browser-side store for the preferences in `lib/shared/prefs.ts`.
 *
 * A module-level store instead of React state at the root: components subscribe to exactly
 * what they read, a change in another tab arrives through the `storage` event, and nothing
 * above them has to re-render.
 */

const listeners = new Set<() => void>();
let cached: Prefs | undefined;

function read(): Prefs {
  if (cached) return cached;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(PREFS_KEY);
  } catch {
    // Storage can be blocked (private modes, strict settings): run on defaults.
  }
  cached = parsePrefs(raw);
  return cached;
}

/** Copies the preferences CSS depends on to `<html>`, the same way the start-up script does. */
function reflect(prefs: Prefs): void {
  const root = document.documentElement;
  for (const key of MIRRORED_PREFS) {
    if (prefs[key] === DEFAULT_PREFS[key]) root.removeAttribute(`data-${key}`);
    else root.setAttribute(`data-${key}`, String(prefs[key]));
  }
  // The browser's own chrome (the status bar of an installed app, the address bar on phones)
  // is painted in this colour; keep it the colour of the page behind it.
  const background = getComputedStyle(root).getPropertyValue("--color-bg").trim();
  if (background) {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", background);
  }
}

function notify(): void {
  listeners.forEach((listener) => listener());
}

/** Another tab changed (or cleared) the preferences. */
function onStorage(event: StorageEvent): void {
  if (event.key !== null && event.key !== PREFS_KEY) return;
  cached = undefined;
  reflect(read());
  notify();
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) {
    window.addEventListener("storage", onStorage);
    // Normally a no-op: the start-up script already did this. It repairs the page if that
    // script could not run.
    reflect(read());
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

/** Current preferences outside of rendering (event handlers, effects). Browser only. */
export function getPrefs(): Prefs {
  return read();
}

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): void {
  const next: Prefs = { ...read(), [key]: value };
  cached = next;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    // Without storage the choice simply lasts until the tab is closed.
  }
  reflect(next);
  notify();
}

/**
 * The saved preferences. The server render and the hydrating render use the defaults (the
 * server cannot know them); the real values arrive in the same pass that finishes hydration.
 * Anything that must be right in the very first frame is driven by CSS from the attributes
 * on `<html>` instead.
 */
export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, read, () => DEFAULT_PREFS);
}

// ---------------------------------------------------------------------------
// Reduced motion
// ---------------------------------------------------------------------------

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeSystemMotion(listener: () => void): () => void {
  const media = window.matchMedia(REDUCED_MOTION_QUERY);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

/**
 * Whether motion should be reduced: the system setting, unless Settings overrides it either
 * way. Use this instead of the animation library's own hook, which only knows the system.
 * CSS gets the same answer through the `motion-reduce:` variant (see `globals.css`).
 */
export function useReduceMotion(): boolean {
  const { motion } = usePrefs();
  const system = useSyncExternalStore(
    subscribeSystemMotion,
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false,
  );
  return motion === "system" ? system : motion === "reduce";
}
