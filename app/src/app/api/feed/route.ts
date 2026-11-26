import { isAddress } from "@solana/kit";

import { route } from "@/lib/server/api";
import { type FeedSort, getFeed } from "@/lib/server/posts";
import { listFollowing } from "@/lib/server/profiles";
import { getSessionWallet } from "@/lib/server/session";
import type { PostKindName } from "@/lib/shared/types";

const KINDS = new Set(["ask", "promise", "auction"]);
const SORTS = new Set(["new", "ending", "funded", "raised"]);

/**
 * Posts read from the chain and joined with off-chain content.
 * `tab=following` limits the feed to creators the signed-in wallet follows;
 * `creator=<wallet>` returns one creator's posts including finished ones.
 */
export const GET = route(async (request: Request) => {
  const params = new URL(request.url).searchParams;
  const kind = params.get("kind");
  const sort = params.get("sort");
  const creator = params.get("creator");

  let creators: string[] | undefined;
  if (creator && isAddress(creator)) {
    creators = [creator];
  } else if (params.get("tab") === "following") {
    const viewer = await getSessionWallet();
    creators = viewer ? await listFollowing(viewer) : [];
  }

  const posts = await getFeed({
    kind: kind && KINDS.has(kind) ? (kind as PostKindName) : undefined,
    sort: sort && SORTS.has(sort) ? (sort as FeedSort) : undefined,
    creators,
    includeClosed: Boolean(creator),
  });
  return Response.json({ posts });
});
