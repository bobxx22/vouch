"use client";

/* eslint-disable @next/next/no-img-element */
import { clsx } from "clsx";
import { Disc3, HandCoins, Handshake } from "lucide-react";
import { useState } from "react";

import { Tag } from "@/components/ui/chip";
import { figureSize } from "@/components/ui/figure";
import { SafeText } from "@/components/ui/sensitive";
import { formatUsd, percentOf } from "@/lib/client/format";
import { useT } from "@/lib/client/i18n";
import { auctionPot, statusLabel } from "@/lib/client/posts";
import { useStreamer } from "@/lib/client/streamer";
import type { PostDto } from "@/lib/shared/types";

export const KIND_ICON = {
  ask: HandCoins,
  promise: Handshake,
  auction: Disc3,
} as const;

/** Colour of a kind's icon: one stop of the brand gradient each (see `--color-kind-*`). */
export const KIND_TEXT: Record<PostDto["kind"], string> = {
  ask: "text-kind-ask",
  promise: "text-kind-promise",
  auction: "text-kind-auction",
};

/** The icon of a kind in its colour: the quick way to tell an ask from a promise or a wheel. */
export function KindGlyph({ kind, className }: { kind: PostDto["kind"]; className?: string }) {
  const Icon = KIND_ICON[kind];
  return <Icon className={clsx("shrink-0", KIND_TEXT[kind], className)} aria-hidden />;
}

export function KindTag({ kind, onMedia = false }: { kind: PostDto["kind"]; onMedia?: boolean }) {
  const t = useT();
  const Icon = KIND_ICON[kind];
  return (
    <Tag onMedia={onMedia} icon={<Icon className={clsx("size-3.5 shrink-0", KIND_TEXT[kind])} aria-hidden />}>
      {t.post.kinds[kind]}
    </Tag>
  );
}

/** The kind as a coloured icon and its name, for a line of small print ("Promise · 2d ago"). */
export function KindMark({ kind, className }: { kind: PostDto["kind"]; className?: string }) {
  const t = useT();
  const Icon = KIND_ICON[kind];
  return (
    <span className={clsx("inline-flex min-w-0 items-center gap-1", className)}>
      <Icon className={clsx("size-3.5 shrink-0", KIND_TEXT[kind])} aria-hidden />
      <span className="truncate">{t.post.kinds[kind]}</span>
    </span>
  );
}

export function StatusTag({ post, onMedia = false }: { post: PostDto; onMedia?: boolean }) {
  const t = useT();
  const tone =
    post.status === "succeeded" || post.status === "paid"
      ? "green"
      : post.status === "failed" || post.status === "cancelled" || post.status === "disputed"
        ? "danger"
        : post.status === "spinning" || post.status === "inReview"
          ? "warn"
          : "neutral";
  return (
    <Tag tone={tone} onMedia={onMedia}>
      {statusLabel(t, post)}
    </Tag>
  );
}

/**
 * Light of a kind, used only for the generated backdrop of posts without media: where the
 * glow sits and how strong it is. Green is kept weaker, because green also means "state".
 */
export const KIND_GLOW: Record<PostDto["kind"], { colour: string; strength: number }> = {
  ask: { colour: "153 69 255", strength: 0.62 },
  promise: { colour: "20 241 149", strength: 0.4 },
  auction: { colour: "220 31 255", strength: 0.5 },
};

/**
 * Background of a post: its picture or video under a scrim, or, when it has none, a black
 * surface lit by one soft glow in the colour of its kind, with a faint dot screen over it.
 */
export function PostBackdrop({
  post,
  className,
  playVideo = false,
}: {
  post: PostDto;
  className?: string;
  playVideo?: boolean;
}) {
  // A picture that fails to load gives way to the generated backdrop, not to a broken-image icon.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  // Streamer mode: a picture may show a face or a place, so the backdrop is generated instead.
  const streamer = useStreamer();
  const first = streamer ? undefined : post.content?.media[0];
  const media = first && first.url !== failedUrl ? first : undefined;
  const glow = KIND_GLOW[post.kind];
  return (
    <div className={clsx("absolute inset-0 overflow-hidden bg-section", className)} aria-hidden>
      {media?.kind === "image" ? (
        <img
          src={media.url}
          alt=""
          className="size-full object-cover"
          draggable={false}
          onError={() => setFailedUrl(media.url)}
        />
      ) : media?.kind === "video" ? (
        <video
          src={media.url}
          className="size-full object-cover"
          muted
          loop
          playsInline
          autoPlay={playVideo}
          preload="metadata"
        />
      ) : (
        <>
          <div
            className="absolute inset-0"
            style={{
              background: [
                `radial-gradient(95% 70% at 82% 6%, rgb(${glow.colour} / ${glow.strength}) 0%, transparent 62%)`,
                `radial-gradient(70% 55% at 4% 34%, rgb(${glow.colour} / ${glow.strength * 0.32}) 0%, transparent 60%)`,
              ].join(", "),
            }}
          />
          <div
            className="absolute inset-0 opacity-60"
            style={{
              backgroundImage: "radial-gradient(rgb(0 0 0 / 0.55) 1px, transparent 1.2px)",
              backgroundSize: "4px 4px",
            }}
          />
        </>
      )}
      <div className="scrim-b absolute inset-0" />
    </div>
  );
}

/** "$35 of $100" (asks, promises) or "$203 in the pot" (auctions), with the number in front. */
export function FundingFigure({ post, size = "lg" }: { post: PostDto; size?: "md" | "lg" }) {
  const t = useT();
  // The class is what browsers without container units fall back to.
  const big = size === "lg" ? "text-[46px]" : "text-[30px]";
  const max = size === "lg" ? 46 : 30;
  // A row that is its own size container; whatever does not fit wraps to a second line
  // instead of leaving the card.
  const row = "flex flex-wrap items-end gap-x-2 gap-y-1 [container-type:inline-size]";
  if (post.kind === "auction") {
    const pot = formatUsd(auctionPot(post), { compact: true });
    return (
      <div className={row}>
        <span className={clsx("stat", big)} style={figureSize(pot, max)}>
          {pot}
        </span>
        <span className="pb-1 text-[13px] text-muted">{t.post.inThePot}</span>
      </div>
    );
  }
  const raised = formatUsd(post.raisedAmount, { compact: true });
  return (
    <div className={row}>
      <span className={clsx("stat", big)} style={figureSize(raised, max)}>
        {raised}
      </span>
      <span className="pb-1 text-[13px] text-muted">
        {t.post.ofGoal(formatUsd(post.goalAmount, { compact: true }))}
      </span>
      <span className="stat ml-auto pb-1 text-[17px] font-normal text-muted">
        {Math.floor(percentOf(post.raisedAmount, post.goalAmount))}%
      </span>
    </div>
  );
}

/** The three best-backed options of an auction as bars: the leader in white, the rest quiet. */
export function AuctionBars({
  post,
  rows = 3,
  phoneRows = 2,
}: {
  post: PostDto;
  /** How many of the best-backed options to show. */
  rows?: number;
  /** How many of them fit on a phone; the rest appear from the wide layout up. */
  phoneRows?: number;
}) {
  const t = useT();
  const options = [...(post.auction?.options ?? [])]
    .map((option) => ({ ...option, value: BigInt(option.amount) }))
    .sort((a, b) => Number(b.value - a.value))
    .slice(0, rows);
  const max = options[0]?.value ?? 0n;

  if (options.length === 0) {
    return <p className="mt-3 text-[13px] text-muted">{t.post.noOptions}</p>;
  }
  return (
    <ul className="mt-3.5 flex flex-col gap-1.5">
      {options.map((option, index) => {
        const share = max > 0n ? Number((option.value * 1000n) / max) / 10 : 0;
        return (
          <li key={option.label} className={clsx("relative h-7", index >= phoneRows && "hidden lg:block")}>
            <div
              className={clsx(
                "absolute inset-y-0 left-0 rounded-[5px]",
                index === 0 ? "bg-white/88" : "bg-white/16",
              )}
              style={{ width: `${Math.max(share, 12)}%` }}
            />
            <div
              className={clsx(
                "relative flex h-full items-center justify-between gap-3 px-2.5 text-[13px] font-medium",
                index === 0 && share > 60 ? "text-black" : "text-ink",
              )}
            >
              <span className="truncate">
                <SafeText text={option.label} />
              </span>
              <span className={clsx("nums shrink-0", index === 0 && share > 90 ? "text-black" : "text-ink")}>
                {formatUsd(option.amount, { compact: true })}
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
