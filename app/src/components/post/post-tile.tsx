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
      className="group relative block aspect-[4/5] overflow-hidden border border-line bg-section outline-none focus-visible:border-white"
    >
      <PostBackdrop post={post} />
      <div className="relative flex h-full flex-col justify-between p-3">
        <div className="flex flex-wrap items-start justify-between gap-1.5">
          <KindTag kind={post.kind} />
          {!open ? (
            <StatusTag post={post} />
          ) : inFeed ? (
            <Tag icon={<Clock className="size-3" aria-hidden />}>
              <Countdown to={post.deadlineTs} />
            </Tag>
          ) : null}
        </div>
        <div>
          {inFeed ? (
            <p className="mb-1 truncate text-[13px] font-semibold text-ink/85">
              {handleOf(post.author)}
            </p>
          ) : null}
          <h3 className="display line-clamp-3 text-[17px] text-balance wrap-anywhere sm:text-xl">
            {post.title}
          </h3>
          <div className="mt-2.5">
            <FundingFigure post={post} size="md" />
          </div>
        </div>
      </div>
    </Link>
  );
}
