import { Suspense } from "react";

import { Feed } from "@/components/feed/feed";
import { FeedSidebar } from "@/components/feed/feed-sidebar";
import { Skeleton } from "@/components/ui/misc";

export default function HomePage() {
  // The filters are read from the address, which the prerendered shell cannot know: the
  // feed renders in the browser behind this boundary, with a placeholder of its frame first.
  // From 1280px the feed has a right column; below that it is the only column.
  return (
    <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_17.5rem] xl:gap-10">
      <div className="min-w-0">
        <Suspense fallback={<FeedFallback />}>
          <Feed />
        </Suspense>
      </div>
      <FeedSidebar />
    </div>
  );
}

function FeedFallback() {
  return (
    <div aria-hidden>
      <div className="mt-4 flex items-center justify-between lg:mt-6">
        <Skeleton className="h-7 w-48 rounded-md" />
        <Skeleton className="h-9 w-24 rounded-[10px]" />
      </div>
      <Skeleton className="mt-4 h-8 w-full rounded-md" />
      <Skeleton className="mx-auto mt-6 aspect-[4/5] w-full max-w-[520px] rounded-2xl" />
    </div>
  );
}
