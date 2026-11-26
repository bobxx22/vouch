import { isAddress } from "@solana/kit";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { ProfileView } from "@/components/profile/profile-view";
import { DynamicMarker } from "@/components/shell/dynamic-marker";
import { Skeleton } from "@/components/ui/misc";
import { resolveUsername } from "@/lib/server/chain";
import { getProfileDto } from "@/lib/server/profiles";

/** Link previews for creators with an on-chain profile; everything else stays generic. */
export async function generateMetadata({ params }: PageProps<"/u/[handle]">): Promise<Metadata> {
  const handle = decodeURIComponent((await params).handle).replace(/^@/, "");
  // The preview reflects the chain as it is now, so it is always produced at request time.
  await connection();
  const wallet = isAddress(handle)
    ? handle
    : await resolveUsername(handle.toLowerCase()).catch(() => undefined);
  const profile = wallet ? await getProfileDto(wallet).catch(() => undefined) : undefined;
  if (!profile?.onChain || !profile.username) return { title: "Profile" };

  const title = profile.displayName
    ? `${profile.displayName} (@${profile.username})`
    : `@${profile.username}`;
  const description =
    profile.bio ?? `Support @${profile.username} on Vouch: asks, bonded promises and wheel auctions.`;
  const image = {
    url: `/api/card/profile/${profile.username}`,
    width: 800,
    height: 800,
    alt: title,
  };
  return {
    title,
    description,
    openGraph: { title, description, type: "profile", images: [image] },
    twitter: { card: "summary", title, description, images: [image.url] },
  };
}

export default function ProfilePage() {
  // The handle comes from the URL, so the profile streams in behind this boundary while the
  // frame of the page is served from the prerendered shell.
  return (
    <>
      <Suspense fallback={<Skeleton className="h-[60dvh] w-full" />}>
        <ProfileView />
      </Suspense>
      <DynamicMarker />
    </>
  );
}
