import { clsx } from "clsx";
import type { CSSProperties } from "react";

type ProgressProps = {
  /** 0..100. Values above 100 fill the bar completely. */
  percent: number;
  /** Bar height in pixels. */
  height?: number;
  /** The gradient is the screen's one loud element: use it on a single bar per view. */
  tone?: "gradient" | "green" | "muted";
  label?: string;
  className?: string;
};

/** Slanted progress bar. The fill animates from wherever it currently is. */
export function Progress({ percent, height = 10, tone = "green", label, className }: ProgressProps) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      aria-label={label}
      className={clsx("slant relative w-full overflow-hidden bg-white/12", className)}
      style={{ height, "--slant-h": `${height}px` } as CSSProperties}
    >
      <div
        className={clsx(
          "slant-end absolute inset-y-0 left-0 w-full origin-left transition-transform duration-500 ease-[var(--ease-out)] motion-reduce:transition-none",
          tone === "gradient" && "bg-gradient-brand",
          tone === "green" && "bg-green",
          tone === "muted" && "bg-white/45",
        )}
        style={
          {
            transform: `scaleX(${clamped / 100})`,
            "--slant-h": `${height}px`,
          } as CSSProperties
        }
      />
    </div>
  );
}
