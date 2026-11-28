import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { toast } from "sonner";

import type { PostDto } from "@/lib/shared/types";

import { api } from "./api";
import { apiErrorMessage } from "./errors";
import { useEnsureSession } from "./hooks";
import { getT } from "./i18n";
import { updatePostInFeeds } from "./posts";

/**
 * Likes from a feed card. The heart changes at once (the count with it) and the server is
 * told afterwards; if it refuses, the card goes back to what it showed. A like needs a
 * session, so the first one may ask the wallet for the free sign-in signature.
 */
export function useLikePost() {
  const queryClient = useQueryClient();
  const ensureSession = useEnsureSession();

  return useCallback(
    async (post: PostDto, liked: boolean): Promise<void> => {
      if (!(await ensureSession())) return;
      const restore = updatePostInFeeds(queryClient, post.address, (current) => ({
        ...current,
        liked,
        likes: Math.max(0, current.likes + (liked === Boolean(current.liked) ? 0 : liked ? 1 : -1)),
      }));
      try {
        const result = await api.like(post.address, liked);
        updatePostInFeeds(queryClient, post.address, (current) => ({
          ...current,
          liked: result.liked,
          likes: result.likes,
        }));
        void queryClient.invalidateQueries({ queryKey: ["post", post.address] });
      } catch (error) {
        restore();
        toast.error(apiErrorMessage(error, getT().post.likeFailed));
      }
    },
    [ensureSession, queryClient],
  );
}
