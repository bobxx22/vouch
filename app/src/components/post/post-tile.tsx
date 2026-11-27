"use client";

import { Clock } from "lucide-react";
import Link from "next/link";

import { Tag } from "@/components/ui/chip";
import { Countdown } from "@/components/ui/misc";
import { handleOf } from "@/lib/client/format";
import type { PostDto } from "@/lib/shared/types";

import { FundingFigure, KindTag, PostBackdrop, StatusTag } from "./post-bits";

/**
 * One cell of a post grid: the profile's grid, and the feed when it is set to "Grid".
 * In the feed a tile also says who is asking and how long is left, which a profile page
 * already makes clear.
 */
export function PostTile({ post, inFeed = false }: { post: PostDto; inFeed?: boolean }) {
  const open = post.status === "active";
  return (
    <Link
      href={`/p/${post.address}`}
      className="group relative block aspect-[4/5] overflow-hidden rounded-xl border border-line bg-section transition-colors duration-200 hover:border-white/30"
    >
      <PostBackdrop post={post} />
      <div className="relative flex h-full flex-col justify-between p-3 sm:p-4">
        <div className="flex flex-wrap items-start justify-between gap-1.5">
          <KindTag kind={post.kind} onMedia />
          {!open ? (
            <StatusTag post={post} onMedia />
          ) : inFeed ? (
            <Tag onMedia icon={<Clock className="size-3 shrink-0" aria-hidden />}>
              <Countdown to={post.deadlineTs} />
            </Tag>
          ) : null}
        </div>
        <div>
          {inFeed ? (
            <p className="mb-1.5 truncate text-[13px] text-ink/80">{handleOf(post.author)}</p>
          ) : null}
          <h3 className="display line-clamp-3 text-[17px] text-balance wrap-anywhere sm:text-xl">
            {post.title}
          </h3>
          <div className="mt-3">
            <FundingFigure post={post} size="md" />
          </div>
        </div>
      </div>
    </Link>
  );
}
