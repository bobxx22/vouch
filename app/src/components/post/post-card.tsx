"use client";

import { Clock, Users } from "lucide-react";

import { Avatar } from "@/components/ui/avatar";
import { Tag } from "@/components/ui/chip";
import { Countdown } from "@/components/ui/misc";
import { Progress } from "@/components/ui/progress";
import { SafeText } from "@/components/ui/sensitive";
import { formatCount, handleOf, percentOf } from "@/lib/client/format";
import { useT } from "@/lib/client/i18n";
import type { PostDto } from "@/lib/shared/types";

import { AuctionBars, FundingFigure, KindTag, PostBackdrop, StatusTag } from "./post-bits";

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
          <SafeText text={post.title} />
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
