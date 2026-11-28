import { clsx } from "clsx";
import { ArrowRight, LoaderCircle } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "danger-quiet" | "gradient";
type Size = "sm" | "md" | "lg";

/*
 * Every action is a pill. What differs is how much it asks for attention:
 * one white pill per screen, outlines for the alternatives, plain text for the rest.
 */
const VARIANTS: Record<Variant, string> = {
  // White fill with a black label: the one primary action of a screen.
  primary: "bg-white text-black hover:bg-white/88",
  secondary: "border border-line-strong text-ink hover:border-white/40 hover:bg-white/8",
  ghost: "text-muted hover:bg-white/6 hover:text-ink",
  // Confirms something that cannot be taken back.
  danger: "bg-danger text-black hover:brightness-110",
  // A destructive choice that sits next to the primary one.
  "danger-quiet": "border border-danger/45 text-danger hover:border-danger/70 hover:bg-danger/10",
  // The brand gradient as a fill: reserved for spinning the wheel.
  gradient: "bg-gradient-brand text-black hover:brightness-110",
};

const SIZES: Record<Size, string> = {
  sm: "h-9 gap-1.5 px-4 text-[13px]",
  md: "h-12 gap-2 px-6 text-[15px]",
  lg: "h-14 gap-2.5 px-7 text-base",
};

/** The dark disc that carries the arrow of a filled button. */
const ARROW_DISC: Record<Size, string> = {
  sm: "-mr-2.5 size-6",
  md: "-mr-3.5 size-8",
  lg: "-mr-4 size-9",
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  /** Shows a spinner and blocks further presses; the label stays so the width does not jump. */
  loading?: boolean;
  full?: boolean;
  icon?: ReactNode;
  /** Ends the button with an arrow: "this takes you forward". On a filled button it sits in a dark disc. */
  arrow?: boolean;
};

/**
 * The classes of a button, for a link that should look like one (a link inside a `<button>`,
 * or the other way round, is not allowed).
 */
export function buttonClasses({
  variant = "primary",
  size = "md",
  full = false,
  className,
}: {
  variant?: Variant;
  size?: Size;
  full?: boolean;
  className?: string;
} = {}): string {
  return clsx(
    "pressable relative inline-flex shrink-0 items-center justify-center rounded-full font-medium tracking-[-0.01em] whitespace-nowrap",
    VARIANTS[variant],
    SIZES[size],
    full && "w-full",
    className,
  );
}

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  full = false,
  icon,
  arrow = false,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  const filled = variant === "primary" || variant === "gradient" || variant === "danger";
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses({
        variant,
        size,
        full,
        className: clsx("disabled:pointer-events-none disabled:opacity-40", className),
      })}
      {...rest}
    >
      {loading ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
      {arrow ? (
        filled ? (
          <span
            className={clsx(
              "flex shrink-0 items-center justify-center rounded-full bg-black text-white",
              ARROW_DISC[size],
            )}
            aria-hidden
          >
            <ArrowRight className={size === "sm" ? "size-3" : "size-4"} />
          </span>
        ) : (
          <ArrowRight className="size-4 shrink-0" aria-hidden />
        )
      ) : null}
    </button>
  );
}
