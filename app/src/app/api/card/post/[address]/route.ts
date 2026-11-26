import { isAddress } from "@solana/kit";

import { postCard } from "@/lib/server/card";
import { getPostDto } from "@/lib/server/posts";

/** Preview picture of a post: used as the icon of its Blink. */
export async function GET(_request: Request, ctx: RouteContext<"/api/card/post/[address]">) {
  const { address } = await ctx.params;
  const post = isAddress(address) ? await getPostDto(address) : undefined;
  if (!post) return new Response("Not found", { status: 404 });
  return postCard(post);
}
