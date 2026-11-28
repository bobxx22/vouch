"use client";

import type { ReactNode } from "react";

import { useT } from "@/lib/client/i18n";

/**
 * The wallet, notifications and streamer indicator on wide screens, in place of a top bar:
 * fixed to the top-right corner of the window (`.wallet-dock`). Each control carries the
 * blurred chrome surface itself, so it stays legible over the content scrolling beneath it.
 */
export function WalletDock({ children }: { children: ReactNode }) {
  const t = useT();
  return (
    <div
      role="group"
      aria-label={t.shell.dockAria}
      className="wallet-dock hidden items-center gap-2 *:chrome *:rounded-full lg:flex"
    >
      {children}
    </div>
  );
}
