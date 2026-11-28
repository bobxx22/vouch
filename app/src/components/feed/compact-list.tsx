"use client";

/* eslint-disable @next/next/no-img-element */
import { clsx } from "clsx";
import { Clock, HandCoins, MessageCircle } from "lucide-react";
import { memo, useState } from "react";

import { KIND_ICON, KindMark } from "@/components/post/post-bits";
import { PostMenu } from "@/components/post/post-menu";
import { Button } from "@/components/ui/button";
import { Countdown, Skeleton } from "@/components/ui/misc";
import { Progress } from "@/components/ui/progress";
import { AppLink as Link } from "@/components/ui/sensitive";
import { formatCount, formatUsd, handleOf, percentOf, timeAgo } from "@/lib/client/format";
import { useT } from "@/lib/client/i18n";
import { auctionPot } from "@/lib/client/posts";
import { maskIfStreamer, useStreamer } from "@/lib/client/streamer";
import type { PostDto } from "@/lib/shared/types";

import { NextPage } from "./feed-list";
import { Highlight } from "./search";

/**
 * The tint of each kind's thumbnail when a post has no picture: the same colour of the kind
 * as its glow in the grid and on the post page (asks purple, promises green, auctions magenta).
 */
const KIND_TINT = {
  ask: "from-[#9945ff]/35 to-[#9945ff]/5 text-kind-ask",
  promise: "from-[#14f195]/25 to-[#14f195]/5 text-kind-promise",
  auction: "from-[#dc1fff]/30 to-[#dc1fff]/5 text-kind-auction",
} as const;

type Props = {
  posts: PostDto[];
  hasNextPage: boolean;
  fetchingNextPage: boolean;
  nextPageFailed: boolean;
  fetchNextPage: () => void;
  onSupport: (post: PostDto) => void;
  onShare: (post: PostDto) => void;
};

/**
 * The compact view: one row per post, as in a link aggregator. A thumbnail (or the kind's
 * icon), the title, who and when, a small funding bar with the money, the time left, the
 * comments, and Support. Many posts fit on a screen, and the money is still the loudest part.
 */
export function CompactList({
  posts,
  hasNextPage,
  fetchingNextPage,
  nextPageFailed,
  fetchNextPage,
  onSupport,
  onShare,
}: Props) {
  const t = useT();
  return (
    <div className="mx-auto w-full max-w-[680px]">
      <ul className="border-t border-line">
        {posts.map((post) => (
          <li key={post.address} data-post={post.address}>
            <CompactRow post={post} onSupport={onSupport} onShare={onShare} />
          </li>
        ))}
      </ul>
      <NextPage
        hasNextPage={hasNextPage}
        fetchingNextPage={fetchingNextPage}
        failed={nextPageFailed}
        fetchNextPage={fetchNextPage}
        endLabel={t.feed.caughtUpTitle}
        retryLabel={t.feed.loadMore}
        failedLabel={t.feed.loadFailed}
        skeleton={<CompactSkeleton />}
      />
    </div>
  );
}

const CompactRow = memo(function CompactRow({
  post,
  onSupport,
  onShare,
}: {
  post: PostDto;
  onSupport: (post: PostDto) => void;
  onShare: (post: PostDto) => void;
}) {
  const t = useT();
  const streamer = useStreamer();
  const href = `/p/${post.address}`;
  const auction = post.kind === "auction";
  const raised = auction ? auctionPot(post) : BigInt(post.raisedAmount);
  const percent = auction ? null : percentOf(post.raisedAmount, post.goalAmount);

  return (
    <article
      aria-label={maskIfStreamer(post.title)}
      className="flex gap-3 border-b border-line py-3.5 sm:gap-4"
    >
      <Link href={href} tabIndex={-1} aria-hidden className="shrink-0 rounded-lg">
        <Thumbnail post={post} hidden={streamer} />
      </Link>

      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <h2 className="min-w-0 flex-1 text-[15px] leading-snug font-medium wrap-anywhere sm:text-[16px]">
            <Link href={href} className="line-clamp-2 rounded-sm hover:underline">
              <Highlight text={post.title} />
            </Link>
          </h2>
          <PostMenu post={post} onShare={onShare} className="-mt-1.5 -mr-2" />
        </div>
        <p className="mt-0.5 flex min-w-0 items-center gap-1 text-[12px] text-muted">
          <Link
            href={`/u/${post.author.username ?? post.author.wallet}`}
            className="min-w-0 truncate rounded-sm hover:text-ink"
          >
            {handleOf(post.author)}
          </Link>
          <span aria-hidden>·</span>
          <KindMark kind={post.kind} className="shrink-0 text-ink/80" />
          <span aria-hidden>·</span>
          <span className="shrink-0">{timeAgo(post.createdTs)}</span>
        </p>

        <div className="mt-2 flex items-center gap-3">
          <p className="min-w-0 shrink-0 text-[13px] whitespace-nowrap">
            <span className="stat text-[15px]">{formatUsd(raised, { compact: true })}</span>{" "}
            <span className="text-muted">
              {auction ? t.post.inThePot : t.post.ofGoal(formatUsd(post.goalAmount, { compact: true }))}
            </span>
          </p>
          {percent === null ? null : (
            <>
              <Progress className="min-w-8 flex-1" percent={percent} tone="muted" label={t.post.funded} />
              <span className="nums shrink-0 text-[12px] text-muted">{Math.floor(percent)}%</span>
            </>
          )}
        </div>

        <div className="mt-2 -ml-2 flex items-center gap-1 text-[12px] text-muted">
          <span className="inline-flex items-center gap-1.5 px-2">
            <Clock className="size-3.5" aria-hidden />
            <span className="sr-only">{t.feed.closesIn}</span>
            <Countdown to={post.deadlineTs} />
          </span>
          <Link
            href={`${href}#comments`}
            aria-label={t.feed.commentsAria(post.comments)}
            className="pressable inline-flex h-8 items-center gap-1.5 rounded-full px-2 hover:bg-white/6 hover:text-ink"
          >
            <MessageCircle className="size-3.5" aria-hidden />
            <span className="nums" aria-hidden>
              {formatCount(post.comments)}
            </span>
          </Link>
          <Button
            size="sm"
            variant="secondary"
            className="ml-auto !h-8 !px-3"
            icon={<HandCoins className="size-3.5" aria-hidden />}
            onClick={() => onSupport(post)}
          >
            <span className="max-[359px]:sr-only">{t.common.support}</span>
          </Button>
        </div>
      </div>
    </article>
  );
});

/** A square of the post's picture, or the icon of its kind on that kind's tint. */
function Thumbnail({ post, hidden }: { post: PostDto; hidden: boolean }) {
  const [failed, setFailed] = useState(false);
  const media = hidden ? undefined : post.content?.media[0];
  const Icon = KIND_ICON[post.kind];
  const frame = "size-16 overflow-hidden rounded-lg border border-line sm:size-[72px]";
  if (media?.kind === "image" && !failed) {
    return (
      <img
        src={media.url}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={clsx(frame, "bg-section object-cover")}
      />
    );
  }
  return (
    <span className={clsx(frame, "flex items-center justify-center bg-gradient-to-br", KIND_TINT[post.kind])}>
      <Icon className="size-6" aria-hidden />
    </span>
  );
}

export function CompactSkeleton() {
  return (
    <div aria-hidden className="border-b border-line">
      {[0, 1, 2].map((row) => (
        <div key={row} className="flex gap-3 py-3.5">
          <Skeleton className="size-16 shrink-0 rounded-lg sm:size-[72px]" />
          <div className="flex-1">
            <Skeleton className="h-4 w-4/5 rounded-sm" />
            <Skeleton className="mt-2 h-3 w-1/3 rounded-sm" />
            <Skeleton className="mt-3 h-2 w-full rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}
