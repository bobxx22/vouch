import { clsx } from "clsx";
import type { ButtonHTMLAttributes, ReactNode } from "react";

type ChipProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  selected?: boolean;
  icon?: ReactNode;
};

/** Filter chip: a small slanted toggle. Selected is white on black, never colour alone. */
export function Chip({ selected = false, icon, className, children, ...rest }: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={clsx(
        "slant pressable inline-flex h-9 shrink-0 items-center gap-1.5 px-4 text-[13px] font-semibold whitespace-nowrap outline-none [--slant-h:2.25rem]",
        "focus-visible:shadow-[inset_0_0_0_2px_#fff]",
        selected ? "bg-white text-black" : "bg-elev-2 text-muted hover:text-ink",
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

/**
 * Static label with the same shape, for kinds and statuses. It keeps its natural width next
 * to other things, but never grows past its container: a label that is too long for a narrow
 * tile (a status in a longer language) is cut with an ellipsis instead of sticking out.
 */
export function Tag({
  tone = "neutral",
  icon,
  children,
  yields = false,
  className,
}: {
  tone?: "neutral" | "green" | "purple" | "magenta" | "danger" | "warn" | "light";
  icon?: ReactNode;
  children: ReactNode;
  /** In a crowded row, let this tag be the part that shrinks (its text ends in an ellipsis). */
  yields?: boolean;
  className?: string;
}) {
  return (
    <span
      className={clsx(
        "slant inline-flex h-6 max-w-full min-w-0 items-center gap-1 px-2.5 text-[11px] leading-none font-bold whitespace-nowrap [--slant-h:1.5rem]",
        yields ? "shrink" : "shrink-0",
        tone === "neutral" && "bg-white/14 text-ink",
        tone === "light" && "bg-white text-black",
        tone === "green" && "bg-green text-black",
        tone === "purple" && "bg-purple text-white",
        tone === "magenta" && "bg-magenta text-black",
        tone === "danger" && "bg-danger text-black",
        tone === "warn" && "bg-warn text-black",
        className,
      )}
    >
      {icon}
      {/* The line box is taller than the tag, so letters with tails are not clipped. */}
      <span className="min-w-0 truncate leading-normal">{children}</span>
    </span>
  );
}
