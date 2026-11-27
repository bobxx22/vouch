"use client";

import { clsx } from "clsx";
import { Clock, Users } from "lucide-react";

import { Avatar } from "@/components/ui/avatar";
import { Tag } from "@/components/ui/chip";
import { Countdown } from "@/components/ui/misc";
import { Progress } from "@/components/ui/progress";
import { formatCount, formatUsd, handleOf, percentOf } from "@/lib/client/format";
import { useT } from "@/lib/client/i18n";
import type { PostDto } from "@/lib/shared/types";

import { FundingFigure, KindTag, PostBackdrop, StatusTag } from "./post-bits";

/**
 * Full-bleed card of a post: picture (or a generated glow), who is asking, the claim, and
 * the money as the loudest element.
 */
export function PostCard({ post, emphasis = false }: { post: PostDto; emphasis?: boolean }) {
  const t = useT();
  const open = post.status === "active";
  return (
    <article className="relative flex size-full flex-col justify-between overflow-hidden rounded-2xl border border-line bg-section select-none">
      <PostBackdrop post={post} playVideo={emphasis} />

      <header className="relative flex items-start justify-between gap-2 p-4">
        <KindTag kind={post.kind} onMedia />
        {open ? (
          <Tag onMedia icon={<Clock className="size-3 shrink-0" aria-hidden />}>
            <Countdown to={post.deadlineTs} />
          </Tag>
        ) : (
          <StatusTag post={post} onMedia />
        )}
      </header>

      <div className="relative p-4 pt-4 lg:p-5 lg:pt-10">
        <div className="flex items-center gap-2.5">
          <Avatar author={post.author} size={28} />
          <span className="truncate text-[14px] font-medium">{handleOf(post.author)}</span>
          <span className="ml-auto flex shrink-0 items-center gap-1 text-[13px] text-muted">
            <Users className="size-3.5" aria-hidden />
            <span className="nums">{formatCount(post.supporterCount)}</span>
          </span>
        </div>

        {/* Phone cards are short: two lines of title, two auction options. */}
        <h2 className="display mt-3 line-clamp-2 text-[26px] text-balance wrap-anywhere lg:line-clamp-3 lg:text-[28px]">
          {post.title}
        </h2>

        <div className="mt-4 lg:mt-5">
          <FundingFigure post={post} />
          {post.kind === "auction" ? (
            <AuctionBars post={post} />
          ) : (
            <Progress
              className="mt-3.5"
              percent={percentOf(post.raisedAmount, post.goalAmount)}
              // The gradient is spent once per screen: on the card in front.
              tone={emphasis ? "gradient" : "muted"}
              label={t.post.funded}
            />
          )}
        </div>
      </div>
    </article>
  );
}

/** The three best-backed options of an auction as bars: the leader in white, the rest quiet. */
function AuctionBars({ post }: { post: PostDto }) {
  const t = useT();
  const options = [...(post.auction?.options ?? [])]
    .map((option) => ({ ...option, value: BigInt(option.amount) }))
    .sort((a, b) => Number(b.value - a.value))
    .slice(0, 3);
  const max = options[0]?.value ?? 0n;

  if (options.length === 0) {
    return <p className="mt-3 text-[13px] text-muted">{t.post.noOptions}</p>;
  }
  return (
    <ul className="mt-3.5 flex flex-col gap-1.5">
      {options.map((option, index) => {
        const share = max > 0n ? Number((option.value * 1000n) / max) / 10 : 0;
        return (
          <li key={option.label} className={clsx("relative h-7", index === 2 && "hidden lg:block")}>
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
              <span className="truncate">{option.label}</span>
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
