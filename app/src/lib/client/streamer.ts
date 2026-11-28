import { useEffect, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { isPseudonymTarget, MASK, maskText, splitHash } from "@/lib/shared/streamer";

import { getT, refreshText } from "./i18n";
import { getPrefs, setPref } from "./prefs";

/**
 * Streamer mode in the browser: nothing on screen may tell a viewer of a stream whose account
 * this is, or give them something to look it up by.
 *
 * - Names, @handles, avatars, addresses, balances and amounts are not rendered at all (a
 *   neutral stand-in takes their place, nothing is merely blurred). The formatting helpers in
 *   `format.ts` and the `Sensitive` component ask `isStreamer()`.
 * - Links to profiles and posts point to random pseudonyms (`/s/<token>`), so neither the
 *   status bar on hover nor the address bar shows a name or an address.
 *
 * The switch is a browser preference (`streamer` in `lib/shared/prefs.ts`); the start-up script
 * applies it before the first paint and keeps the page hidden until masking is active.
 */

// ---------------------------------------------------------------------------
// On or off
// ---------------------------------------------------------------------------

let active = false;
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether masking is on. For code outside rendering and for the formatting helpers. */
export function isStreamer(): boolean {
  return active;
}

/**
 * Switches masking on or off. Every component that shows text re-renders (the dictionary is
 * handed out anew), so nothing keeps a string formatted under the other setting.
 */
export function setStreamerActive(value: boolean): void {
  if (active === value) return;
  active = value;
  aliases.clear();
  if (!value) clearPseudonyms();
  refreshText();
  notify();
}

/** Whether masking is on, for rendering. False on the server and while hydrating. */
export function useStreamer(): boolean {
  return useSyncExternalStore(subscribe, () => active, () => false);
}

// ---------------------------------------------------------------------------
// Who is who
// ---------------------------------------------------------------------------

/** The connected wallet: shown as "You" (which says nothing about which account it is). */
let self: string | null = null;
const aliases = new Map<string, number>();

export function setSelf(wallet: string | null | undefined): void {
  self = wallet ?? null;
}

export type Role = "creator" | "supporter" | "member";

/**
 * A stand-in name for a wallet: "You" for the connected one, otherwise the role and a number
 * that stays the same for the same wallet while the mode is on ("Creator #2"), so a list
 * stays readable without saying who anyone is.
 */
export function aliasOf(wallet: string, role: Role = "creator"): string {
  const t = getT().streamer;
  if (self && wallet === self) return t.you;
  let number = aliases.get(wallet);
  if (number === undefined) {
    number = aliases.size + 1;
    aliases.set(wallet, number);
  }
  return t.alias[role](number);
}

/** Free text with addresses, @handles and amounts replaced, when the mode is on. */
export function maskIfStreamer(text: string): string {
  return active ? maskText(text) : text;
}

export { MASK };

// ---------------------------------------------------------------------------
// Pseudonyms for links
// ---------------------------------------------------------------------------

const tokens = new Map<string, string>();
const targets = new Map<string, string>();
const pending = new Set<string>();
const waiting = new Map<string, ((token: string | null) => void)[]>();
let linkVersion = 0;
const linkListeners = new Set<() => void>();
let flushTimer: ReturnType<typeof setTimeout> | undefined;
let session: Promise<boolean> | null = null;

function notifyLinks(): void {
  linkVersion += 1;
  linkListeners.forEach((listener) => listener());
}

function clearPseudonyms(): void {
  tokens.clear();
  targets.clear();
  pending.clear();
  for (const list of waiting.values()) list.forEach((resolve) => resolve(null));
  waiting.clear();
  session = null;
  notifyLinks();
}

/** Starts (or restarts) the server side of the mode: a new secret, so old pseudonyms die. */
export function startSession(): Promise<boolean> {
  session = fetch("/api/streamer/session", { method: "POST", credentials: "same-origin" })
    .then((response) => response.ok)
    .catch(() => false);
  return session;
}

export async function endSession(): Promise<void> {
  session = null;
  await fetch("/api/streamer/session", { method: "DELETE", credentials: "same-origin" }).catch(
    () => undefined,
  );
}

async function request(batch: string[], retry = true): Promise<Record<string, string> | null> {
  const response = await fetch("/api/streamer/links", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ targets: batch }),
  }).catch(() => null);
  if (response?.status === 401 && retry) {
    // The browser's secret expired (it lives a day) or was never set: start again, once.
    if (await startSession()) return request(batch, false);
    return null;
  }
  if (!response?.ok) return null;
  return ((await response.json()) as { links: Record<string, string> }).links;
}

/** All links that one render of a screen asked for go out in one request. */
async function flush(): Promise<void> {
  flushTimer = undefined;
  const batch = [...pending];
  pending.clear();
  if (batch.length === 0 || !active) return;
  if (session) await session;
  for (let start = 0; start < batch.length; start += 200) {
    const part = batch.slice(start, start + 200);
    const links = active ? await request(part) : null;
    for (const target of part) {
      const token = links?.[target] ?? null;
      if (token) {
        tokens.set(target, token);
        targets.set(token, target);
      }
      waiting.get(target)?.forEach((resolve) => resolve(token));
      waiting.delete(target);
    }
  }
  notifyLinks();
}

function ask(target: string): void {
  if (tokens.has(target) || pending.has(target)) return;
  pending.add(target);
  flushTimer ??= setTimeout(() => void flush(), 0);
}

/** The pseudonym of a page, asking the server for it if needed. `null` if it cannot be had. */
export function ensurePseudonym(target: string): Promise<string | null> {
  const known = tokens.get(target);
  if (known) return Promise.resolve(known);
  return new Promise((resolve) => {
    waiting.set(target, [...(waiting.get(target) ?? []), resolve]);
    ask(target);
  });
}

/** What the page under a pseudonym is: the server told the page, the page tells the store. */
export function rememberPseudonym(token: string, target: string): void {
  if (tokens.get(target) === token) return;
  tokens.set(target, token);
  targets.set(token, target);
  notifyLinks();
}

export function targetOf(token: string): string | undefined {
  return targets.get(token);
}

/**
 * The address to put in a link. With the mode off, the page itself. With it on, the page's
 * pseudonym, or `null` while it is being fetched (the link then waits for it when clicked).
 * Anything that is not a profile or a post is never hidden.
 */
export function useSafeHref(href: string): string | null {
  const streamer = useStreamer();
  const { path, hash } = splitHash(href);
  const hidden = streamer && isPseudonymTarget(path);
  useSyncExternalStore(
    (listener) => {
      linkListeners.add(listener);
      return () => linkListeners.delete(listener);
    },
    () => linkVersion,
    () => 0,
  );
  useEffect(() => {
    if (hidden) ask(path);
  }, [hidden, path]);
  if (!hidden) return href;
  const token = tokens.get(path);
  return token ? `/s/${token}${hash}` : null;
}

/** Where a click should go: the page, or with the mode on its pseudonym. */
export async function safePath(href: string): Promise<string> {
  const { path, hash } = splitHash(href);
  if (!active || !isPseudonymTarget(path)) return href;
  const token = await ensurePseudonym(path);
  // Without a pseudonym the click goes nowhere rather than showing the page's real address.
  return token ? `/s/${token}${hash}` : window.location.pathname;
}

// ---------------------------------------------------------------------------
// Turning the mode on and off
// ---------------------------------------------------------------------------

/**
 * The address bar as streamer mode wants it: a profile or post page behind its pseudonym, and
 * no query that could name someone (a search for "@nova"). Replaced, never pushed.
 */
export async function hideLocation(): Promise<void> {
  const { pathname, search, hash } = window.location;
  let path = pathname;
  if (isPseudonymTarget(pathname)) {
    const token = await ensurePseudonym(pathname);
    if (!token || !active || window.location.pathname !== pathname) return;
    path = `/s/${token}`;
  }
  const params = new URLSearchParams(search);
  for (const name of ["q", "scope", "viewer", "creator"]) params.delete(name);
  const query = params.toString();
  const next = `${path}${query ? `?${query}` : ""}${hash}`;
  if (next !== `${pathname}${search}${hash}`) {
    window.history.replaceState(window.history.state, "", next);
  }
}

/** The real address of the page on screen, when it is shown under a pseudonym. */
function realLocation(): string | null {
  const match = /^\/s\/([0-9A-Za-z]+)$/.exec(window.location.pathname);
  const target = match ? targets.get(match[1]!) : undefined;
  return target ? `${target}${window.location.search}${window.location.hash}` : null;
}

/**
 * The switch itself (Settings, the indicator, Shift+S). On: a new server secret, then the
 * address bar is hidden and a hint about full screen and browser suggestions appears. Off:
 * the page gets its real address back and every pseudonym of this browser is deleted.
 */
export async function setStreamerMode(on: boolean): Promise<void> {
  const t = getT().streamer;
  if (on) {
    setPref("streamer", "on");
    await startSession();
    await hideLocation();
    toast(t.on, { description: t.hint, duration: 12_000 });
    return;
  }
  const real = realLocation();
  setPref("streamer", "off");
  if (real) window.history.replaceState(window.history.state, "", real);
  await endSession();
  toast(t.off);
}

export function toggleStreamerMode(): Promise<void> {
  return setStreamerMode(getPrefs().streamer !== "on");
}

/**
 * Keeps the tab title and the link-preview tags neutral while the mode is on. The start-up
 * script does the same from the first byte when the page loads with the mode on; this covers
 * turning it on later. Returns the function that stops watching.
 */
export function guardTitle(title: string): () => void {
  const neutral = () => {
    if (!active) return;
    if (document.title !== title) document.title = title;
    for (const meta of document.querySelectorAll(
      'meta[property^="og:"],meta[name^="twitter:"],meta[name="description"]',
    )) {
      if (meta.getAttribute("content") !== title) meta.setAttribute("content", title);
    }
  };
  neutral();
  const observer = new MutationObserver(neutral);
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["content"],
  });
  return () => observer.disconnect();
}
