import { useId } from "react";

/**
 * The app's own mark: two slanted bars (a "V" split into strokes) next to the name.
 * It borrows the slant from Solana's visual language without using Solana's logo.
 */
export function Wordmark({ compact = false }: { compact?: boolean }) {
  // The mark is on the page twice (rail and top bar). A gradient id must be unique per copy,
  // otherwise the visible copy points at the gradient of the hidden one and loses its fill.
  const gradientId = useId();
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg
        width={compact ? 26 : 30}
        height={compact ? 22 : 26}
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
      <span className="display text-[22px] tracking-[-0.04em] text-ink">Vouch</span>
    </span>
  );
}
