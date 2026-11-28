"use client";

import { useQuery } from "@tanstack/react-query";

import { PostTile } from "@/components/post/post-tile";
import { Button } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { api } from "@/lib/client/api";
import { useEnsureSession, useSession, useWallet } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";

/** One's own saved posts: a tab of one's own profile, visible only to oneself. */
export function SavedPosts() {
  const t = useT();
  const { address } = useWallet();
  const session = useSession();
  const ensureSession = useEnsureSession();
  const signedIn = Boolean(address) && session.wallet === address;
  const saved = useQuery({
    queryKey: ["saved", address],
    queryFn: async () => (await api.saved()).posts,
    enabled: signedIn,
    staleTime: 10_000,
  });

  if (!signedIn) {
    return (
      <EmptyState
        title={t.profile.savedEmptyTitle}
        action={<Button onClick={() => void ensureSession()}>{t.common.signIn}</Button>}
      >
        {t.profile.savedEmptyBody}
      </EmptyState>
    );
  }
  if (saved.isLoading) {
    return (
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
        <Skeleton className="aspect-[10/13] sm:aspect-[4/5]" />
        <Skeleton className="aspect-[10/13] sm:aspect-[4/5]" />
      </div>
    );
  }
  const posts = saved.data ?? [];
  if (posts.length === 0) {
    return <EmptyState title={t.profile.savedEmptyTitle}>{t.profile.savedEmptyBody}</EmptyState>;
  }
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
      {posts.map((post) => (
        <li key={post.address}>
          <PostTile post={post} inFeed />
        </li>
      ))}
    </ul>
  );
}
