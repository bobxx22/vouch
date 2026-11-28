"use client";

import { clsx } from "clsx";
import { Clock } from "lucide-react";
import type { ReactNode } from "react";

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
 *
 * `menu` (the feed's "…") sits in the tile's top-right corner, in line with its tags. It is a
 * button, so it lies over the link rather than inside it. With a mouse it shows while the tile
 * is hovered or has the keyboard's focus; on a touch screen it is always there.
 */
export function PostTile({
  post,
  inFeed = false,
  menu,
}: {
  post: PostDto;
  inFeed?: boolean;
  menu?: ReactNode;
}) {
  const open = post.status === "active";
  const tile = (
    <Link
      href={`/p/${post.address}`}
      className="group @container relative block aspect-[10/13] overflow-hidden rounded-xl border border-line bg-section transition-colors duration-200 group-hover/tile:border-white/30 hover:border-white/30 focus-visible:outline-offset-0 sm:aspect-[4/5]"
    >
      <PostBackdrop post={post} />
      <div className="relative flex h-full flex-col justify-between p-3 sm:p-4">
        <div
          className={clsx(
            "flex items-start gap-1.5",
            // With a menu in the corner the tags stack on the left; the first one, in line with
            // the menu, leaves it its place.
            menu ? "flex-col [&>:first-child]:max-w-[calc(100%-2.5rem)]" : "flex-wrap justify-between",
          )}
        >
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
  if (!menu) return tile;
  return (
    <div className="group/tile relative">
      {tile}
      <div className="absolute top-3 right-3 flex group-focus-within/tile:opacity-100 group-hover/tile:opacity-100 has-[[aria-expanded=true]]:opacity-100 motion-safe:transition-opacity motion-safe:duration-150 sm:top-4 sm:right-4 [@media(hover:hover)_and_(pointer:fine)]:opacity-0">
        {menu}
      </div>
    </div>
  );
}
