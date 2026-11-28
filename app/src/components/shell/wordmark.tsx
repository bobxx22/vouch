import { useId } from "react";

/**
 * The app's own mark: two slanted bars (a "V" split into strokes) next to the name.
 * It borrows the slant from Solana's visual language without using Solana's logo, and it is
 * one of the two places in the interface where that slant appears.
 */
export function Wordmark({ compact = false }: { compact?: boolean }) {
  // The mark is on the page twice (rail and top bar). A gradient id must be unique per copy,
  // otherwise the visible copy points at the gradient of the hidden one and loses its fill.
  const gradientId = useId();
  return (
    // In the rail the gap is what keeps the name out of sight when only the mark fits.
    <span className={compact ? "inline-flex items-center gap-2.5" : "inline-flex items-center gap-3"}>
      <svg
        width={compact ? 22 : 26}
        height={compact ? 19 : 22.5}
        viewBox="0 0 30 26"
        fill="none"
        aria-hidden
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="30" y2="26" gradientUnits="userSpaceOnUse">
            <stop stopColor="#9945FF" />
            <stop offset="1" stopColor="#14F195" />
          </linearGradient>
        </defs>
        <path d="M0 0h8l7.2 26h-8L0 0Z" fill={`url(#${gradientId})`} />
        <path d="M22 0h8l-7.2 26h-8L22 0Z" fill="#fff" />
      </svg>
      <span className="text-[21px] leading-none font-semibold tracking-[-0.04em] text-ink" translate="no">
        Vouch
      </span>
    </span>
  );
}
