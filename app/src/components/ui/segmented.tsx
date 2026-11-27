"use client";

import { clsx } from "clsx";
import { type KeyboardEvent, type ReactNode, useRef } from "react";

export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
  icon?: ReactNode;
};

type SegmentedProps<T extends string> = {
  /** Names the group for assistive technology (usually the visible label next to it). */
  label: string;
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  /** Icons only, for tight spots; the labels stay as accessible names and tooltips. */
  compact?: boolean;
  className?: string;
};

/**
 * A choice between a few options that are all visible at once.
 *
 * It is a radio group: one tab stop, arrow keys move the choice. The chosen option is white
 * on black like a selected chip, so the state never rests on colour alone. Options are
 * finger-sized on phones and tighter from the tablet width up.
 */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  compact = false,
  className,
}: SegmentedProps<T>) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = (index + step + options.length) % options.length;
    onChange(options[next]!.value);
    buttons.current[next]?.focus();
  };

  return (
    <div role="radiogroup" aria-label={label} className={clsx("flex gap-1", className)}>
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            title={compact ? option.label : undefined}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={clsx(
              "slant pressable inline-flex items-center justify-center gap-1.5 text-[13px] font-semibold whitespace-nowrap outline-none",
              compact
                ? "h-9 w-10 shrink-0 [--slant-h:2.25rem] min-[360px]:w-11"
                : "h-11 min-w-0 flex-1 px-3 [--slant-h:2.75rem] sm:h-9 sm:[--slant-h:2.25rem]",
              // The slant clips outlines, so focus is drawn inside the shape: purple on the
              // white (selected) fill, white on the dark one.
              selected
                ? "bg-white text-black focus-visible:shadow-[inset_0_0_0_3px_var(--color-purple)]"
                : "bg-elev-2 text-muted hover:text-ink focus-visible:shadow-[inset_0_0_0_2px_#fff]",
            )}
          >
            {option.icon}
            <span className={compact ? "sr-only" : "truncate"}>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
