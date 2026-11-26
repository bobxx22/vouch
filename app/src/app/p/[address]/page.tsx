import { isAddress } from "@solana/kit";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { PostView } from "@/components/post/post-view";
import { DynamicMarker } from "@/components/shell/dynamic-marker";
import { Skeleton } from "@/components/ui/misc";
import { formatActionUsd } from "@/lib/server/actions";
import { getPostDto } from "@/lib/server/posts";
import { escrowRule } from "@/lib/shared/rules";

/**
 * Link previews: the title, the money so far and the escrow rule, with the same card picture
 * the post's Blink uses. Read from the chain when the link is unfurled.
 */
export async function generateMetadata({ params }: PageProps<"/p/[address]">): Promise<Metadata> {
  const { address } = await params;
  // The preview reflects the chain as it is now, so it is always produced at request time.
  await connection();
  const post = isAddress(address) ? await getPostDto(address).catch(() => undefined) : undefined;
  if (!post) return { title: "Post" };

  const pot = (post.auction?.options ?? []).reduce((sum, option) => sum + BigInt(option.amount), 0n);
  const money =
    post.kind === "auction"
      ? `${formatActionUsd(pot)} in the pot.`
      : `${formatActionUsd(post.raisedAmount)} of ${formatActionUsd(post.goalAmount)} raised.`;
  const description = `${money} ${escrowRule(post)}`;
  const image = { url: `/api/card/post/${address}`, width: 800, height: 800, alt: post.title };
  return {
    title: post.title,
    description,
    openGraph: { title: post.title, description, type: "article", images: [image] },
    twitter: { card: "summary", title: post.title, description, images: [image.url] },
  };
}

export default function PostPage() {
  // The post address comes from the URL, so everything that depends on it streams in
  // behind this boundary while the frame of the page is served from the prerendered shell.
  return (
    <>
      <Suspense fallback={<Skeleton className="h-[60dvh] w-full" />}>
        <PostView />
      </Suspense>
      <DynamicMarker />
    </>
  );
}
