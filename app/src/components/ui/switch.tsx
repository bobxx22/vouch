"use client";

import { clsx } from "clsx";

/**
 * An on/off switch for a setting that is either on or off. Green is the colour of state, so
 * "on" is a green track; the knob moves with a transform only.
 */
export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Accessible name (usually the visible label of the row). */
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={clsx(
        "pressable relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors duration-200 disabled:opacity-40",
        // 28px to look at, 44px to touch.
        "after:absolute after:-inset-2 after:content-['']",
        checked ? "border-green bg-green" : "border-line-strong bg-section",
      )}
    >
      <span
        aria-hidden
        className={clsx(
          "absolute top-1/2 left-[3px] size-5 -translate-y-1/2 rounded-full transition-transform duration-200 ease-out motion-reduce:transition-none",
          checked ? "translate-x-5 bg-black" : "bg-muted",
        )}
      />
    </button>
  );
}
