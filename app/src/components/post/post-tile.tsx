"use client";

import { Clock } from "lucide-react";

import { Tag } from "@/components/ui/chip";
import { Countdown } from "@/components/ui/misc";
import { AppLink as Link } from "@/components/ui/sensitive";
import { handleOf } from "@/lib/client/format";
import type { PostDto } from "@/lib/shared/types";

import { Highlight } from "@/components/feed/search";

import { FundingFigure, KindTag, PostBackdrop, StatusTag } from "./post-bits";

/**
 * One cell of a post grid: the profile's grid, and the feed when it is set to "Grid".
 * In the feed a tile also says who is asking and how long is left, which a profile page
 * already makes clear.
 *
 * A tile is its own size container. On the narrowest phones two tiles share 320px, and a
 * long title with a wrapped amount would not fit a fixed shape: there the tile is a little
 * taller, the title keeps two lines, and the time left (which the post page shows) gives way.
 */
export function PostTile({ post, inFeed = false }: { post: PostDto; inFeed?: boolean }) {
  const open = post.status === "active";
  return (
    <Link
      href={`/p/${post.address}`}
      className="group @container relative block aspect-[10/13] overflow-hidden rounded-xl border border-line bg-section transition-colors duration-200 hover:border-white/30 sm:aspect-[4/5]"
    >
      <PostBackdrop post={post} />
      <div className="relative flex h-full flex-col justify-between p-3 sm:p-4">
        <div className="flex flex-wrap items-start justify-between gap-1.5">
          <KindTag kind={post.kind} onMedia />
          {!open ? (
            <StatusTag post={post} onMedia />
          ) : inFeed ? (
            <Tag
              onMedia
              className="@max-[10.25rem]:hidden"
              icon={<Clock className="size-3 shrink-0" aria-hidden />}
            >
              <Countdown to={post.deadlineTs} />
            </Tag>
          ) : null}
        </div>
        <div>
          {inFeed ? (
            <p className="mb-1.5 truncate text-[13px] text-ink/80">{handleOf(post.author)}</p>
          ) : null}
          <h3 className="display line-clamp-2 text-[17px] text-balance wrap-anywhere @[13rem]:line-clamp-3 sm:text-xl">
            <Highlight text={post.title} />
          </h3>
          <div className="mt-3">
            <FundingFigure post={post} size="md" />
          </div>
        </div>
      </div>
    </Link>
  );
}
