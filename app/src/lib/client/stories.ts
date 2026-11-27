import { useQuery } from "@tanstack/react-query";

import type { Dictionary } from "@/lib/i18n";
import type { StoryDto } from "@/lib/shared/types";

import { api } from "./api";
import { formatUsd } from "./format";

/**
 * Story queries. Both are keyed by the signed-in wallet because what the server returns
 * depends on who is asking (locked stories come back as a blurred preview only).
 */

export function useStoryTray(viewer: string | null) {
  return useQuery({
    queryKey: ["story-tray", viewer],
    queryFn: api.storyTray,
    refetchInterval: 30_000,
    select: (data) => data.tray,
  });
}

export function useStories(creator: string | undefined, viewer: string | null, enabled = true) {
  return useQuery({
    queryKey: ["stories", creator, viewer],
    queryFn: () => api.stories(creator!),
    enabled: Boolean(creator) && enabled,
    // Signed media links live for five minutes; refresh well before they run out.
    staleTime: 60_000,
    refetchInterval: 180_000,
    select: (data) => data.stories,
  });
}

/** Short label of who may open a story: shown on the story itself and in the composer. */
export function accessLabel(
  t: Dictionary,
  story: Pick<StoryDto, "access" | "minSupport">,
): string {
  const labels = t.stories.access;
  switch (story.access) {
    case "public":
      return labels.public;
    case "followers":
      return labels.followers;
    case "supporters":
      return labels.supporters(formatUsd(story.minSupport));
    case "post_donors":
      return labels.postDonors;
  }
}
