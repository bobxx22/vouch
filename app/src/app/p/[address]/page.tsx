import type { Metadata } from "next";
import { Suspense } from "react";

import { PostView } from "@/components/post/post-view";
import { Skeleton } from "@/components/ui/misc";

export const metadata: Metadata = {
  title: "Post",
};

export default function PostPage() {
  // The post address comes from the URL, so everything that depends on it streams in
  // behind this boundary while the frame of the page is served from the prerendered shell.
  return (
    <Suspense fallback={<Skeleton className="h-[60dvh] w-full" />}>
      <PostView />
    </Suspense>
  );
}
