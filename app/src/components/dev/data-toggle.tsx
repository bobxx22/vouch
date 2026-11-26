"use client";

import { clsx } from "clsx";

import { fixtureMode, setFixtureMode } from "@/lib/client/api";
import { useMounted } from "@/lib/client/hooks";

const MODES = [
  { value: null, label: "Live" },
  { value: "worst", label: "Worst case" },
  { value: "empty", label: "Empty" },
  { value: "one", label: "One" },
] as const;

/**
 * Development-only switch between live data and stress fixtures (see `lib/client/fixtures.ts`).
 * Deliberately plain: it is tooling, not part of the design. Never rendered in production.
 */
export function DataToggle() {
  const mounted = useMounted();
  if (!mounted) return null;
  const current = fixtureMode();
  return (
    <div
      role="group"
      aria-label="Data source (development)"
      className="fixed bottom-[calc(var(--tabbar-h)+var(--safe-bottom)+0.5rem)] left-1/2 z-40 flex -translate-x-1/2 gap-0.5 rounded-full bg-neutral-200 p-0.5 font-sans text-[11px] text-neutral-700 opacity-80 shadow-lg hover:opacity-100 lg:right-4 lg:bottom-3 lg:left-auto lg:translate-x-0"
    >
      {MODES.map((mode) => (
        <button
          key={mode.label}
          type="button"
          aria-pressed={current === mode.value}
          onClick={() => {
            setFixtureMode(mode.value);
            window.location.reload();
          }}
          className={clsx(
            "rounded-full px-2.5 py-1 whitespace-nowrap",
            current === mode.value ? "bg-white font-semibold text-black shadow-sm" : "hover:text-black",
          )}
        >
          {mode.label}
        </button>
      ))}
    </div>
  );
}
