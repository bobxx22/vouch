"use client";

import { clsx } from "clsx";
import { Check, Copy, ExternalLink } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { formatUsd, shortAddress, timeLeft } from "@/lib/client/format";
import { useNow } from "@/lib/client/hooks";
import { useLocale, useT } from "@/lib/client/i18n";
import { MASK, useStreamer } from "@/lib/client/streamer";
import { explorerAddressUrl, explorerTxUrl } from "@/lib/solana/deployment";

/** Middle-truncated address in monospace with one-tap copy and an Explorer link. */
export function AddressPill({
  value,
  kind = "address",
  className,
}: {
  value: string;
  kind?: "address" | "tx";
  className?: string;
}) {
  const t = useT();
  const streamer = useStreamer();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard access can be denied; the address stays selectable as a fallback.
    }
  };

  // Streamer mode: no address, no copy button and no Explorer link (each would give it away).
  if (streamer) {
    return (
      <span className={clsx("inline-flex items-center font-mono text-[13px] text-muted", className)}>
        {MASK}
      </span>
    );
  }

  return (
    <span className={clsx("inline-flex items-center gap-1 font-mono text-[13px] text-muted", className)}>
      <button
        type="button"
        onClick={copy}
        className="pressable inline-flex items-center gap-1.5 py-1 hover:text-ink"
        aria-label={
          copied
            ? t.common.copied
            : kind === "tx"
              ? t.common.copySignature(value)
              : t.common.copyAddress(value)
        }
      >
        <span className="nums">{shortAddress(value)}</span>
        {copied ? (
          <Check className="size-3.5 text-green" aria-hidden />
        ) : (
          <Copy className="size-3.5" aria-hidden />
        )}
      </button>
      <a
        href={kind === "tx" ? explorerTxUrl(value) : explorerAddressUrl(value)}
        target="_blank"
        rel="noopener noreferrer"
        className="pressable p-1 hover:text-ink"
        aria-label={t.common.openInExplorer}
      >
        <ExternalLink className="size-3.5" aria-hidden />
      </a>
    </span>
  );
}

export function ExplorerLink({
  value,
  kind = "address",
  children,
  className,
}: {
  value: string;
  kind?: "address" | "tx";
  children: ReactNode;
  className?: string;
}) {
  // An Explorer link leads straight to the account: not shown in streamer mode.
  const streamer = useStreamer();
  if (streamer) return null;
  return (
    <a
      href={kind === "tx" ? explorerTxUrl(value) : explorerAddressUrl(value)}
      target="_blank"
      rel="noopener noreferrer"
      className={clsx(
        "inline-flex items-center gap-1 text-[13px] font-medium text-muted underline decoration-white/25 underline-offset-4 hover:text-ink",
        className,
      )}
    >
      {children}
      <ExternalLink className="size-3.5" aria-hidden />
    </a>
  );
}

/** Live countdown to a Unix timestamp. Renders a stable placeholder until the clock is known. */
export function Countdown({
  to,
  endedLabel,
  className,
}: {
  to: number;
  /** Shown once the time is up; "Ended" in the language on screen by default. */
  endedLabel?: string;
  className?: string;
}) {
  const now = useNow();
  // The label is built from the dictionary, so it has to follow the language.
  useLocale();
  if (now === 0) return <span className={clsx("nums", className)}>&nbsp;</span>;
  const left = timeLeft(to, now);
  return (
    <span className={clsx("nums", left.urgent && !left.ended && "text-warn", className)}>
      {left.ended ? (endedLabel ?? left.label) : left.label}
    </span>
  );
}

/** One figure with its caption: the unit of the "numbers first" layout. */
export function Stat({
  value,
  label,
  size = "md",
  className,
}: {
  value: ReactNode;
  label: ReactNode;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  return (
    <div className={clsx("min-w-0", className)}>
      <div
        className={clsx(
          "stat truncate",
          size === "sm" && "text-lg",
          size === "md" && "text-2xl",
          size === "lg" && "text-4xl",
        )}
      >
        {value}
      </div>
      <div className="mt-1.5 truncate text-[12px] text-muted">{label}</div>
    </div>
  );
}

export function Usd({ value, compact, className }: { value: bigint | string; compact?: boolean; className?: string }) {
  useLocale();
  useStreamer();
  return <span className={clsx("nums", className)}>{formatUsd(value, { compact })}</span>;
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-xl border border-line bg-section px-6 py-10">
      <h2 className="display text-2xl">{title}</h2>
      {children ? <p className="max-w-md text-[15px] leading-relaxed text-muted">{children}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/** Placeholder block. It has the radius of a card unless the caller gives it a shape of its own. */
export function Skeleton({ className }: { className?: string }) {
  const shaped = /(^|\s)rounded-/.test(className ?? "");
  return <div className={clsx("animate-pulse bg-white/6", !shaped && "rounded-xl", className)} aria-hidden />;
}

/** Field wrapper with a real label and room for a hint or an error below. */
export function Field({
  label,
  hint,
  error,
  children,
  htmlFor,
}: {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-2 block text-[13px] font-medium text-ink">
        {label}
      </label>
      {children}
      {error ? (
        <p className="mt-2 text-[13px] text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-2 text-[13px] leading-snug text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

/** Text fields: a faint fill, a hairline, a small radius. Focus brightens the border. */
export const inputClass =
  "block w-full min-w-0 rounded-lg border border-line-strong bg-white/4 px-4 py-3 text-ink placeholder:text-faint outline-none transition-colors duration-200 focus:border-white/70";
