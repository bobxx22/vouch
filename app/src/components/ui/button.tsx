import { clsx } from "clsx";
import { LoaderCircle } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "light";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  // Green fill with a black label: about 14:1 contrast, the one primary action per screen.
  primary: "slant bg-green text-black hover:brightness-110",
  secondary: "slant bg-elev-2 text-ink hover:bg-[#262633]",
  light: "slant bg-white text-black hover:bg-white/90",
  danger: "slant bg-danger text-black hover:brightness-110",
  ghost: "text-muted hover:text-ink",
};

const SIZES: Record<Size, string> = {
  sm: "h-9 px-4 text-[13px] [--slant-h:2.25rem]",
  md: "h-12 px-6 text-[15px] [--slant-h:3rem]",
  lg: "h-14 px-8 text-base [--slant-h:3.5rem]",
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  /** Shows a spinner and blocks further presses; the label stays so the width does not jump. */
  loading?: boolean;
  full?: boolean;
  icon?: ReactNode;
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  full = false,
  icon,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={clsx(
        "pressable relative inline-flex shrink-0 items-center justify-center gap-2 font-semibold whitespace-nowrap outline-none",
        // The slant clips normal outlines, so focus is drawn inside the shape.
        "focus-visible:shadow-[inset_0_0_0_2px_#fff]",
        "disabled:pointer-events-none disabled:opacity-45",
        VARIANTS[variant],
        SIZES[size],
        full && "w-full",
        className,
      )}
      {...rest}
    >
      {loading ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
}
