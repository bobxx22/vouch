"use client";

import { EyeOff } from "lucide-react";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useLayoutEffect } from "react";

import { useUi } from "@/app/providers";
import { useWallet } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import { usePrefs } from "@/lib/client/prefs";
import {
  guardTitle,
  hideLocation,
  rememberPseudonym,
  setSelf,
  setStreamerActive,
  toggleStreamerMode,
  useStreamer,
} from "@/lib/client/streamer";
import { STREAMER_TITLE } from "@/lib/shared/prefs";

/** True while the keyboard is being used to type somewhere. */
function isTyping(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  return Boolean(
    element && (/^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName) || element.isContentEditable),
  );
}

/**
 * Applies the saved streamer-mode preference. Masking is switched on in a layout effect, before
 * the browser paints, and only then is the page allowed to show (`data-streamer-ready`, which
 * the start-up script's CSS waits for). Also: the "You" of the stand-in names, the tab title,
 * Shift+S, and the address bar on every navigation. Mount once, near the root.
 */
export function StreamerSync() {
  const on = usePrefs().streamer === "on";
  const { address } = useWallet();

  useLayoutEffect(() => {
    setSelf(address);
    setStreamerActive(on);
    document.documentElement.setAttribute("data-streamer-ready", "");
  }, [on, address]);

  useEffect(() => (on ? guardTitle(STREAMER_TITLE) : undefined), [on]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || !event.shiftKey) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // The physical key as well: on a Cyrillic layout the same key types "Ы".
      if (event.key !== "S" && event.code !== "KeyS") return;
      if (isTyping(event.target)) return;
      event.preventDefault();
      void toggleStreamerMode();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // A development aid: `__vouchStreamerScan()` in the console lists what still shows an
  // address, a @handle or an amount (see lib/client/streamer-scan.ts).
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    void import("@/lib/client/streamer-scan").then(({ scanPage }) => {
      (window as unknown as { __vouchStreamerScan?: typeof scanPage }).__vouchStreamerScan = scanPage;
    });
  }, []);

  return on ? (
    <Suspense fallback={null}>
      <StreamerLocation />
    </Suspense>
  ) : null;
}

/** Every page shown while the mode is on gets its address hidden, also after a plain link. */
function StreamerLocation() {
  const pathname = usePathname();
  const active = useStreamer();
  useEffect(() => {
    if (active) void hideLocation();
  }, [active, pathname]);
  return null;
}

/**
 * The page behind a pseudonym tells the store what it is, so that turning the mode off can put
 * the real address back in the address bar.
 */
export function PseudonymRoute({ token, target }: { token: string; target: string }) {
  useEffect(() => rememberPseudonym(token, target), [token, target]);
  return null;
}

/**
 * Shown in the top bar while the mode is on: plain to see, saying nothing about the account.
 * It opens Settings rather than switching the mode off, so a slip of the mouse on stream does
 * not undo it.
 */
export function StreamerIndicator() {
  const on = useStreamer();
  const { openSettings } = useUi();
  const t = useT();
  if (!on) return null;
  return (
    <button
      type="button"
      onClick={openSettings}
      aria-label={t.streamer.indicatorAria}
      className="pressable inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-warn/45 px-3 text-warn transition-colors duration-200 hover:border-warn/70 max-sm:w-9 max-sm:justify-center max-sm:px-0"
    >
      <EyeOff className="size-4 shrink-0" aria-hidden />
      <span className="eyebrow max-sm:hidden">{t.streamer.indicator}</span>
    </button>
  );
}
