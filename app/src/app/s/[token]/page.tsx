import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { PostView } from "@/components/post/post-view";
import { ProfileView } from "@/components/profile/profile-view";
import { LinkExpired } from "@/components/shell/link-expired";
import { PseudonymRoute } from "@/components/shell/streamer";
import { Skeleton } from "@/components/ui/misc";
import { resolvePseudonym } from "@/lib/server/streamer";
import { STREAMER_TITLE } from "@/lib/shared/prefs";

/**
 * A page under a streamer-mode pseudonym (`/s/<token>`). The server looks the token up for this
 * browser (its secret is in an HTTP-only cookie) and renders the profile or post it stands for,
 * while the address bar keeps the pseudonym: a reload, the back button and a new tab all work.
 *
 * Rendered on the server rather than rewritten in the proxy: the lookup needs the database and
 * the cookie, which a page has as a matter of course, and the page can set neutral metadata of
 * its own instead of the target's. A token that does not open always gets the same page.
 */
export const metadata: Metadata = {
  title: { absolute: STREAMER_TITLE },
  description: STREAMER_TITLE,
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function PseudonymPage({ params }: PageProps<"/s/[token]">) {
  return (
    <Suspense fallback={<Skeleton className="h-[60dvh] w-full" />}>
      <Resolved params={params} />
    </Suspense>
  );
}

async function Resolved({ params }: { params: Promise<{ token: string }> }) {
  // Answered per request: the token belongs to the browser that sends the cookie.
  await connection();
  const { token } = await params;
  const target = await resolvePseudonym(token);
  if (!target) return <LinkExpired />;
  const [, kind, value] = target.split("/") as [string, "u" | "p", string];
  return (
    <>
      <PseudonymRoute token={token} target={target} />
      {kind === "p" ? <PostView address={value} /> : <ProfileView handle={value} />}
    </>
  );
}
