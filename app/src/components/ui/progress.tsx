import { clsx } from "clsx";
import type { CSSProperties } from "react";

type ProgressProps = {
  /** 0..100. Values above 100 fill the bar completely. */
  percent: number;
  /** Bar height in pixels. */
  height?: number;
  /** The gradient is one of the few loud things in the app: use it on a single bar per view. */
  tone?: "gradient" | "green" | "muted";
  label?: string;
  className?: string;
};

const MOVE =
  "absolute inset-0 transition-transform duration-500 ease-[var(--ease-out)] motion-reduce:transition-none";

/**
 * Funding progress: a thin rounded track whose fill ends in a slanted cut, the one place
 * besides the mark where the parallelogram shows up.
 *
 * Two layers move in opposite directions. The outer one is the mask (it carries the cut) and
 * slides in from the left; the inner one is the colour and slides back by the same amount, so
 * the gradient stays fixed to the track and is revealed, purple first, green at the goal.
 * Both are transforms, so the bar animates from wherever it currently is without layout.
 */
export function Progress({ percent, height = 6, tone = "green", label, className }: ProgressProps) {
  const clamped = Math.max(0, Math.min(100, percent));
  const full = clamped >= 99.5;
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      aria-label={label}
      className={clsx("relative w-full overflow-hidden rounded-full bg-white/10", className)}
      style={{ height }}
    >
      <div
        className={clsx(MOVE, !full && "slant-end")}
        style={
          {
            transform: `translateX(${clamped - 100}%)`,
            "--slant-h": `${height}px`,
          } as CSSProperties
        }
      >
        <div className={MOVE} style={{ transform: `translateX(${100 - clamped}%)` }}>
          {tone === "green" ? (
            <div className="absolute inset-0 bg-green" />
          ) : (
            // Quiet and gradient fills lie on top of each other: a bar that becomes the one in
            // focus (the feed scrolled to it) fades into the gradient instead of switching.
            <>
              <div className="absolute inset-0 bg-white/45" />
              <div
                className={clsx(
                  "bg-gradient-brand absolute inset-0 transition-opacity duration-300 ease-[var(--ease-quiet)] motion-reduce:transition-none",
                  tone === "gradient" ? "opacity-100" : "opacity-0",
                )}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
