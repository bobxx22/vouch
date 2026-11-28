import { Suspense } from "react";

import { Feed } from "@/components/feed/feed";
import { Skeleton } from "@/components/ui/misc";

export default function HomePage() {
  // The filters are read from the address, which the prerendered shell cannot know: the
  // feed renders in the browser behind this boundary, with a placeholder of its frame first.
  return (
    <Suspense fallback={<FeedFallback />}>
      <Feed />
    </Suspense>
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
