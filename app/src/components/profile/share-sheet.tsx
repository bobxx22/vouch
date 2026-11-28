"use client";

import { Check, Copy, ExternalLink } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { useOrigin } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import { useStreamer } from "@/lib/client/streamer";
import { CLUSTER } from "@/lib/solana/deployment";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Path of the page being shared, e.g. `/p/<address>`. */
  path: string;
  /** Path of the Solana Action behind it, if money can be sent to this page. */
  action?: string;
  /** What the Blink does: "tip", "back this post". */
  actionLabel?: string;
};

/** Blinks are unfurled by a client; this one renders any Action URL, including devnet ones. */
function blinkUrl(actionUrl: string): string {
  return `https://dial.to/?action=${encodeURIComponent(`solana-action:${actionUrl}`)}&cluster=${CLUSTER}`;
}

/**
 * Two links for one page: the page itself, and its Blink (a Solana Action that lets people
 * send money from wherever the link is posted, without opening the app).
 */
export function ShareSheet({ open, onOpenChange, title, path, action, actionLabel }: Props) {
  const origin = useOrigin();
  const t = useT();
  const streamer = useStreamer();

  const pageUrl = `${origin}${path}`;
  const blink = action ? blinkUrl(`${origin}${action}`) : null;
  const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])/.test(origin);

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={title}>
      {streamer ? (
        <p className="text-[15px] leading-relaxed text-muted">{t.streamer.shareHidden}</p>
      ) : (
      <div className="flex flex-col gap-6">
        <CopyRow label={t.shareSheet.link} value={pageUrl} />

        {blink ? (
          <div>
            <CopyRow label={t.shareSheet.blink} value={blink} />
            <p className="mt-2 text-[13px] leading-relaxed text-muted">
              {t.shareSheet.blinkBody(actionLabel ?? t.shareSheet.sendMoney)}
            </p>
            {local ? (
              <p className="mt-2 text-[13px] leading-relaxed text-warn">{t.shareSheet.localNote}</p>
            ) : (
              <a href={blink} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block rounded-full">
                <Button
                  variant="secondary"
                  size="sm"
                  tabIndex={-1}
                  icon={<ExternalLink className="size-4" aria-hidden />}
                >
                  {t.shareSheet.preview}
                </Button>
              </a>
            )}
          </div>
        ) : null}
      </div>
      )}
    </Sheet>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard access can be denied; the field below stays selectable.
    }
  };

  return (
    <div>
      <p className="eyebrow mb-2.5 text-faint">{label}</p>
      <div className="flex items-stretch gap-2">
        <input
          readOnly
          value={value}
          aria-label={label}
          onFocus={(event) => event.currentTarget.select()}
          className="min-w-0 flex-1 rounded-lg border border-line-strong bg-white/4 px-3 py-3 font-mono text-[13px] text-muted outline-none transition-colors duration-200 focus:border-white/70"
          style={{ fontSize: 13 }}
        />
        <Button
          variant="secondary"
          onClick={() => void copy()}
          icon={copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
        >
          {copied ? t.common.copied : t.common.copy}
        </Button>
      </div>
    </div>
  );
}
