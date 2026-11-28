"use client";

import { Check, Copy, QrCode } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Sheet } from "@/components/ui/sheet";
import { useOrigin, useResetOnOpen } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import { useStreamer } from "@/lib/client/streamer";
import { solanaPayUrl } from "@/lib/shared/solana-pay";
import type { PostDto } from "@/lib/shared/types";
import { NETWORK_LABEL } from "@/lib/solana/deployment";

const PRESETS = [1, 5, 20, 50] as const;

type Target =
  | { kind: "post"; post: PostDto }
  | { kind: "profile"; username: string; handle: string };

/**
 * "Pay with phone": a Solana Pay QR for a contribution or a tip. The QR holds a transaction
 * request (`solana:<https URL>`): a wallet app scans it, asks our server for the transaction,
 * and the server answers with the same instruction the app would build (the Blink endpoint),
 * so the payment counts towards the supporter's on-chain total like any other.
 */
export function PayWithPhone({
  target,
  appearance = "ghost",
  className,
}: {
  target: Target;
  /** "row": a quiet text action (a post's action row); "ghost": an icon pill (a profile). */
  appearance?: "row" | "ghost";
  className?: string;
}) {
  const t = useT();
  const streamer = useStreamer();
  const [open, setOpen] = useState(false);
  // The QR is a link to this very post or person: nothing to show on a stream.
  if (streamer) return null;
  if (target.kind === "post" && target.post.status !== "active") return null;
  return (
    <>
      {appearance === "row" ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`pressable inline-flex items-center gap-1.5 rounded-sm text-[13px] font-medium text-muted hover:text-ink ${className ?? ""}`}
        >
          <QrCode className="size-4" aria-hidden />
          {t.solanaPay.button}
        </button>
      ) : (
        <Button
          variant="ghost"
          aria-label={t.solanaPay.button}
          className={className}
          icon={<QrCode className="size-4" aria-hidden />}
          onClick={() => setOpen(true)}
        >
          <span className="max-sm:sr-only">{t.solanaPay.button}</span>
        </Button>
      )}
      <PaySheet target={target} open={open} onOpenChange={setOpen} />
    </>
  );
}

function PaySheet({
  target,
  open,
  onOpenChange,
}: {
  target: Target;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useT();
  const s = t.solanaPay;
  const origin = useOrigin();
  const [amount, setAmount] = useState<number>(5);
  const auction = target.kind === "post" && target.post.kind === "auction" ? target.post.auction : undefined;
  const [option, setOption] = useState(0);
  const [svg, setSvg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const optionId = useId();
  useResetOnOpen(open, () => {
    setAmount(5);
    setOption(0);
    setCopied(false);
  });

  const endpoint =
    target.kind === "post"
      ? `${origin}/api/actions/contribute/${target.post.address}`
      : `${origin}/api/actions/tip/${target.username}`;
  const link = origin
    ? solanaPayUrl(endpoint, { amount: String(amount), ...(auction ? { option: String(option) } : {}) })
    : "";

  useEffect(() => {
    if (!open || !link) return;
    let cancelled = false;
    void QRCode.toString(link, {
      type: "svg",
      errorCorrectionLevel: "M",
      margin: 1,
      color: { dark: "#000000", light: "#ffffff" },
    }).then((value) => {
      if (!cancelled) setSvg(value);
    });
    return () => {
      cancelled = true;
    };
  }, [open, link]);

  const title = target.kind === "post" ? s.titlePost : s.titleProfile(target.handle);

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={title} description={s.description(NETWORK_LABEL)}>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t.common.amount}>
        {PRESETS.map((value) => (
          <Chip key={value} selected={amount === value} onClick={() => setAmount(value)}>
            ${value}
          </Chip>
        ))}
      </div>

      {auction ? (
        <div className="mt-4">
          <label htmlFor={optionId} className="mb-2 block text-[13px] font-medium">
            {t.contribute.option}
          </label>
          <select
            id={optionId}
            value={option}
            onChange={(event) => setOption(Number(event.target.value))}
            className="block w-full rounded-lg border border-line-strong bg-elev px-3 py-2.5 text-ink"
          >
            {auction.options.map((entry, index) => (
              <option key={entry.label} value={index}>
                {entry.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <div className="mt-5 flex justify-center">
        <div
          className="aspect-square w-full max-w-[280px] rounded-2xl bg-white p-3 [&_svg]:size-full"
          role="img"
          aria-label={s.qrAria(`$${amount}`)}
          // The SVG is produced locally by the QR library from our own link.
          dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
        />
      </div>

      <ol className="mt-5 flex flex-col gap-2 text-[14px] leading-relaxed text-muted">
        <li>1. {s.step1}</li>
        <li>2. {s.step2(`$${amount}`)}</li>
        <li>3. {s.step3}</li>
      </ol>

      <Button
        className="mt-5"
        size="sm"
        variant="ghost"
        icon={copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
        onClick={() => {
          void navigator.clipboard.writeText(link).then(() => setCopied(true)).catch(() => undefined);
        }}
      >
        {copied ? t.common.copied : s.copy}
      </Button>
      <p className="mt-3 text-[12px] leading-snug text-faint">{s.note}</p>
    </Sheet>
  );
}
