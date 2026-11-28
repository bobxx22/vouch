import { isAddress } from "@solana/kit";

import { closedWallets } from "@/lib/server/accounts";
import { blockedBy } from "@/lib/server/blocks";
import { feedFiltersOf } from "@/lib/server/curation";
import { fail, route } from "@/lib/server/api";
import { getFeedPage, matchPosts } from "@/lib/server/posts";
import { listFollowing } from "@/lib/server/profiles";
import { getSessionWallet } from "@/lib/server/session";
import {
  decodeCursor,
  FEED_PAGE_MAX,
  FEED_SORTS,
  type FeedCursor,
  type FeedSort,
} from "@/lib/shared/feed";
import { normalizeSearch, SEARCH_MAX_CHARS } from "@/lib/shared/search";
import type { FeedPageDto, PostKindName } from "@/lib/shared/types";

const KINDS = new Set(["ask", "promise", "auction"]);

/**
 * Posts read from the chain and joined with off-chain content.
 *
 * - `tab=following` limits the feed to creators the signed-in wallet follows;
 * - `creator=<wallet>` returns one creator's posts including finished ones;
 * - `q=<words>` keeps the posts whose title or description contains them (any case);
 * - `limit=<n>` cuts the result into pages; `cursor=<opaque>` (from the previous page's
 *   `nextCursor`) continues after it. Without `limit` everything comes in one answer.
 */
export const GET = route(async (request: Request) => {
  const params = new URL(request.url).searchParams;
  const kind = params.get("kind");
  const sortParam = params.get("sort");
  const creator = params.get("creator");
  const sort: FeedSort = (FEED_SORTS as readonly string[]).includes(sortParam ?? "")
    ? (sortParam as FeedSort)
    : "new";

  let limit: number | undefined;
  const limitParam = params.get("limit");
  if (limitParam !== null) {
    limit = Number(limitParam);
    if (!Number.isInteger(limit) || limit < 1 || limit > FEED_PAGE_MAX) {
      fail(400, "Invalid page size.");
    }
  }

  let cursor: FeedCursor | undefined;
  const cursorParam = params.get("cursor");
  if (cursorParam !== null) {
    cursor = decodeCursor(cursorParam);
    if (!cursor || cursor.sort !== sort || limit === undefined) fail(400, "Invalid page cursor.");
  }

  const search = params.get("q")?.trim() ?? "";
  if (Array.from(search).length > SEARCH_MAX_CHARS) fail(400, "Search is too long.");

  const viewer = await getSessionWallet();
  let creators: string[] | undefined;
  if (creator && isAddress(creator)) {
    creators = [creator];
  } else if (params.get("tab") === "following") {
    creators = viewer ? await listFollowing(viewer) : [];
  }

  // A creator's own page lists everything; the feed and the search leave out closed accounts
  // and the creators the viewer blocked.
  let hideCreators: Set<string> | undefined;
  let hidePosts: Set<string> | undefined;
  if (!(creators && creator)) {
    const [closed, blocked, own] = await Promise.all([
      closedWallets(),
      blockedBy(viewer),
      feedFiltersOf(viewer),
    ]);
    hideCreators = new Set([...closed, ...blocked, ...own.mutedCreators]);
    hidePosts = own.hiddenPosts;
  }

  const page = await getFeedPage({
    kind: kind && KINDS.has(kind) ? (kind as PostKindName) : undefined,
    sort,
    creators,
    includeClosed: Boolean(creator),
    limit,
    cursor,
    viewer,
    hideCreators,
    hidePosts,
    match: normalizeSearch(search) ? matchPosts(search) : undefined,
  });
  return Response.json(page satisfies FeedPageDto);
});
