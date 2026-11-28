import { clsx } from "clsx";
import type { ButtonHTMLAttributes, ReactNode } from "react";

type ChipProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  selected?: boolean;
  icon?: ReactNode;
};

/**
 * A small pill that toggles: amount presets, durations, access levels. Unselected it is an
 * outline; selected it is filled white, so the state never rests on colour alone.
 */
export function Chip({ selected = false, icon, className, children, ...rest }: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={clsx(
        "pressable inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium whitespace-nowrap",
        selected
          ? "border-white bg-white text-black"
          : "border-line-strong text-muted hover:border-white/40 hover:text-ink",
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

type Tone = "neutral" | "green" | "purple" | "magenta" | "danger" | "warn";

const TONE_TEXT: Record<Tone, string> = {
  neutral: "text-ink/85",
  green: "text-green",
  purple: "text-purple-soft",
  magenta: "text-magenta",
  danger: "text-danger",
  warn: "text-warn",
};

/**
 * Static label for kinds and statuses, in the label voice: mono, uppercase, small. Every tag
 * has the same quiet backing; a tone shows as a dot and the colour of the words. It keeps its
 * natural width next to other things, but never grows past its container: a label that is too
 * long for a narrow tile (a status in a longer language) is cut with an ellipsis instead of
 * sticking out.
 */
export function Tag({
  tone = "neutral",
  icon,
  children,
  yields = false,
  onMedia = false,
  className,
}: {
  tone?: Tone;
  icon?: ReactNode;
  children: ReactNode;
  /** In a crowded row, let this tag be the part that shrinks (its text ends in an ellipsis). */
  yields?: boolean;
  /** The tag lies on a picture: give it a dark, lightly blurred backing of its own. */
  onMedia?: boolean;
  className?: string;
}) {
  return (
    <span
      className={clsx(
        "eyebrow inline-flex h-6 max-w-full min-w-0 items-center gap-1.5 rounded-sm px-2 leading-none whitespace-nowrap",
        yields ? "shrink" : "shrink-0",
        onMedia ? "on-media" : "bg-white/8",
        TONE_TEXT[tone],
        className,
      )}
    >
      {icon ??
        (tone === "neutral" ? null : (
          <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden />
        ))}
      {/* The line box is taller than the tag, so letters with tails are not clipped. */}
      <span className="min-w-0 truncate leading-normal">{children}</span>
    </span>
  );
}
