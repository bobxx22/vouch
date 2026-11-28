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
 * It is a radio group: one tab stop, arrow keys move the choice. The options share one quiet
 * track and the chosen one is a raised pill inside it, so the state is a shape as well as a
 * colour. Options are finger-sized on phones and tighter from the tablet width up; the
 * compact form is a small pair of icons whose touch area reaches past its outline.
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
    <div
      role="radiogroup"
      aria-label={label}
      className={clsx(
        "border border-line bg-section p-0.5",
        compact ? "inline-flex shrink-0 gap-0.5 rounded-[10px]" : "flex gap-0.5 rounded-full",
        className,
      )}
    >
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
              "pressable relative inline-flex items-center justify-center gap-1.5 text-[13px] font-medium whitespace-nowrap",
              compact
                ? // 32px to look at, 44px to touch.
                  "size-8 shrink-0 rounded-lg after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-['']"
                : "h-10 min-w-0 flex-1 rounded-full px-3 sm:h-8",
              selected
                ? "bg-elev-3 text-ink shadow-[inset_0_0_0_1px_var(--color-line-strong)]"
                : "text-muted hover:text-ink",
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
