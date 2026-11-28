"use client";

import { clsx } from "clsx";
import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

type SelectMenuProps<T extends string> = {
  /** What is being chosen; the accessible name of the control. */
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  /** Name of the form control, for the browser and for tools that read the page. */
  name?: string;
  icon?: ReactNode;
  /** On phones show the icon only; the choice is still named when the menu opens. */
  compactOnPhones?: boolean;
  /** Show the icon only at every size (the icon itself names the current choice). */
  iconOnly?: boolean;
  className?: string;
};

/**
 * One compact control instead of a row of buttons: the current choice with a chevron, and
 * the platform's own menu behind it.
 *
 * What you see is a label; the real `<select>` lies on top of it, invisible. That keeps the
 * keyboard, the screen reader and the native picker of a phone for free, and the control can
 * be small without making iOS zoom: the select itself stays at 16px.
 */
export function SelectMenu<T extends string>({
  label,
  value,
  options,
  onChange,
  name,
  icon,
  compactOnPhones = false,
  iconOnly = false,
  className,
}: SelectMenuProps<T>) {
  const current = options.find((option) => option.value === value);
  return (
    <span
      className={clsx(
        "relative inline-flex h-[38px] shrink-0 items-center gap-1.5 rounded-[10px] border border-line px-3 text-[13px] font-medium text-muted transition-colors duration-200 hover:border-line-strong hover:text-ink",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-white",
        className,
      )}
    >
      {icon}
      {iconOnly ? null : (
        <span className={clsx("truncate", compactOnPhones && "max-sm:hidden")} aria-hidden>
          {current?.label}
        </span>
      )}
      <ChevronDown
        className={clsx("size-3.5 shrink-0", compactOnPhones && "max-[419px]:hidden")}
        aria-hidden
      />
      <select
        aria-label={label}
        name={name}
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
        // The colours are for the menu the platform draws: without them Windows shows a
        // white list on a dark page.
        className="absolute inset-0 size-full cursor-pointer appearance-none bg-elev text-ink opacity-0"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </span>
  );
}
