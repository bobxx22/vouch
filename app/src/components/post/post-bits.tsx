"use client";

/* eslint-disable @next/next/no-img-element */
import { clsx } from "clsx";
import { Disc3, HandCoins, Handshake } from "lucide-react";
import { type CSSProperties, useState } from "react";

import { Tag } from "@/components/ui/chip";
import { figureSize } from "@/components/ui/figure";
import { formatUsd, percentOf } from "@/lib/client/format";
import { useT } from "@/lib/client/i18n";
import { auctionPot, statusLabel } from "@/lib/client/posts";
import type { PostDto } from "@/lib/shared/types";

const KIND_ICON = {
  ask: HandCoins,
  promise: Handshake,
  auction: Disc3,
} as const;

export function KindTag({ kind }: { kind: PostDto["kind"] }) {
  const t = useT();
  const Icon = KIND_ICON[kind];
  return (
    <Tag tone="light" icon={<Icon className="size-3.5" aria-hidden />}>
      {t.post.kinds[kind]}
    </Tag>
  );
}

export function StatusTag({ post }: { post: PostDto }) {
  const t = useT();
  const tone =
    post.status === "succeeded" || post.status === "paid"
      ? "green"
      : post.status === "failed" || post.status === "cancelled" || post.status === "disputed"
        ? "danger"
        : post.status === "spinning" || post.status === "inReview"
          ? "warn"
          : "neutral";
  return <Tag tone={tone}>{statusLabel(t, post)}</Tag>;
}

/** Accent of a kind, used only for the generated backdrop of posts without media. */
const KIND_ACCENT: Record<PostDto["kind"], string> = {
  ask: "#9945ff",
  promise: "#14f195",
  auction: "#dc1fff",
};

/**
 * Background of a post: its picture or video under a scrim, or, when it has none, a dark
 * surface cut by one large slanted shape in the accent of its kind.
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
  const first = post.content?.media[0];
  const media = first && first.url !== failedUrl ? first : undefined;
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
            className="absolute -top-[10%] -right-[35%] h-[70%] w-[120%] opacity-90"
            style={
              {
                background: KIND_ACCENT[post.kind],
                clipPath: "polygon(38% 0, 100% 0, 62% 100%, 0 100%)",
              } as CSSProperties
            }
          />
          <div
            className="absolute -top-[4%] -right-[62%] h-[70%] w-[120%] bg-white/12"
            style={{ clipPath: "polygon(38% 0, 100% 0, 62% 100%, 0 100%)" }}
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
  const big = size === "lg" ? "text-[44px]" : "text-3xl";
  const max = size === "lg" ? 44 : 30;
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
        <span className="pb-1.5 text-[13px] text-muted">{t.post.inThePot}</span>
      </div>
    );
  }
  const raised = formatUsd(post.raisedAmount, { compact: true });
  return (
    <div className={row}>
      <span className={clsx("stat", big)} style={figureSize(raised, max)}>
        {raised}
      </span>
      <span className="pb-1.5 text-[13px] text-muted">
        {t.post.ofGoal(formatUsd(post.goalAmount, { compact: true }))}
      </span>
      <span className="stat ml-auto pb-1 text-lg text-muted">
        {Math.floor(percentOf(post.raisedAmount, post.goalAmount))}%
      </span>
    </div>
  );
}
