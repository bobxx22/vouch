import { assertNotCrossSite, requireWallet, route } from "@/lib/server/api";
import { savedPosts } from "@/lib/server/curation";
import { getFeed } from "@/lib/server/posts";

/** The signed-in wallet's saved posts, the latest save first. */
export const GET = route(async (request: Request) => {
  assertNotCrossSite(request);
  const wallet = await requireWallet();
  const order = await savedPosts(wallet);
  if (order.length === 0) return Response.json({ posts: [] });
  const keep = new Set(order);
  const posts = await getFeed({ includeClosed: true, viewer: wallet, match: async () => keep });
  const rank = new Map(order.map((address, index) => [address, index]));
  return Response.json({
    posts: posts.sort((a, b) => (rank.get(a.address) ?? 0) - (rank.get(b.address) ?? 0)),
  });
});
