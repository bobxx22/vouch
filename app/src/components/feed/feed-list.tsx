"use client";

import { useCallback, useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { useT } from "@/lib/client/i18n";
import { useLikePost } from "@/lib/client/likes";
import type { PostDto } from "@/lib/shared/types";

import { FeedCard } from "./feed-card";
import { useFocusTracker } from "./focus";

type Props = {
  posts: PostDto[];
  hasNextPage: boolean;
  fetchingNextPage: boolean;
  /** The last attempt to load the next page failed. */
  nextPageFailed: boolean;
  fetchNextPage: () => void;
  onSupport: (post: PostDto) => void;
  onShare: (post: PostDto) => void;
};

/**
 * The list view: full cards one after another. The next page is asked for while the reader
 * is still about two screens from the end, so scrolling does not run into a wait.
 */
export function FeedList({
  posts,
  hasNextPage,
  fetchingNextPage,
  nextPageFailed,
  fetchNextPage,
  onSupport,
  onShare,
}: Props) {
  const t = useT();
  const tracker = useFocusTracker();
  const like = useLikePost();
  const onLike = useCallback((post: PostDto, liked: boolean) => void like(post, liked), [like]);

  return (
    <div className="mx-auto flex w-full max-w-[520px] flex-col gap-0 sm:gap-6">
      {posts.map((post) => (
        <FeedCard
          key={post.address}
          post={post}
          tracker={tracker}
          onSupport={onSupport}
          onShare={onShare}
          onLike={onLike}
        />
      ))}
      <NextPage
        hasNextPage={hasNextPage}
        fetchingNextPage={fetchingNextPage}
        failed={nextPageFailed}
        fetchNextPage={fetchNextPage}
        endLabel={t.feed.caughtUpTitle}
        retryLabel={t.feed.loadMore}
        failedLabel={t.feed.loadFailed}
        skeleton={<FeedCardSkeleton />}
      />
    </div>
  );
}

/**
 * The end of a paged list: an invisible line that asks for the next page as it comes near,
 * a placeholder while that page loads, a button when loading failed (or for people who do
 * not scroll with a wheel or a finger), and a quiet "that was all" at the very end.
 */
export function NextPage({
  hasNextPage,
  fetchingNextPage,
  failed,
  fetchNextPage,
  endLabel,
  retryLabel,
  failedLabel,
  skeleton,
}: {
  hasNextPage: boolean;
  fetchingNextPage: boolean;
  failed: boolean;
  fetchNextPage: () => void;
  endLabel: string;
  retryLabel: string;
  failedLabel: string;
  skeleton: React.ReactNode;
}) {
  const sentinel = useRef<HTMLDivElement>(null);
  const load = useRef(fetchNextPage);
  useEffect(() => {
    load.current = fetchNextPage;
  }, [fetchNextPage]);

  useEffect(() => {
    const element = sentinel.current;
    if (!element || !hasNextPage || failed) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) load.current();
      },
      { rootMargin: "1400px 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasNextPage, failed, fetchingNextPage]);

  if (!hasNextPage) {
    return (
      <p className="eyebrow flex items-center justify-center gap-2 py-10 text-faint">
        <span className="size-1.5 rounded-full bg-green" aria-hidden />
        {endLabel}
      </p>
    );
  }
  return (
    <div>
      <div ref={sentinel} aria-hidden />
      {fetchingNextPage ? (
        skeleton
      ) : (
        <div className="flex flex-col items-center gap-3 py-8">
          {failed ? <p className="text-[14px] text-muted">{failedLabel}</p> : null}
          <Button variant="secondary" size="sm" onClick={fetchNextPage}>
            {retryLabel}
          </Button>
        </div>
      )}
    </div>
  );
}

/** The shape of a card while it loads: header, picture, actions, figure, two lines. */
export function FeedCardSkeleton() {
  return (
    <div className="pb-6 sm:rounded-2xl sm:border sm:border-line sm:bg-section sm:pb-5" aria-hidden>
      <div className="flex items-center gap-3 py-3 sm:px-4">
        <Skeleton className="size-9 shrink-0 rounded-full" />
        <div className="flex-1">
          <Skeleton className="h-3.5 w-28 rounded-sm" />
          <Skeleton className="mt-2 h-3 w-20 rounded-sm" />
        </div>
      </div>
      <Skeleton className="-mx-4 aspect-[4/5] rounded-none sm:mx-0" />
      <div className="sm:px-4">
        <div className="flex items-center gap-3 pt-4">
          <Skeleton className="size-7 rounded-full" />
          <Skeleton className="size-7 rounded-full" />
          <Skeleton className="size-7 rounded-full" />
          <Skeleton className="ml-auto h-9 w-28 rounded-full" />
        </div>
        <Skeleton className="mt-5 h-11 w-40 rounded-md" />
        <Skeleton className="mt-4 h-1.5 w-full rounded-full" />
        <Skeleton className="mt-5 h-3.5 w-full rounded-sm" />
        <Skeleton className="mt-2 h-3.5 w-2/3 rounded-sm" />
      </div>
    </div>
  );
}
