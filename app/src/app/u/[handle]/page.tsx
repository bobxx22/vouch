import type { Metadata } from "next";
import { Suspense } from "react";

import { ProfileView } from "@/components/profile/profile-view";
import { Skeleton } from "@/components/ui/misc";

export const metadata: Metadata = {
  title: "Profile",
};

export default function ProfilePage() {
  // The handle comes from the URL, so the profile streams in behind this boundary while the
  // frame of the page is served from the prerendered shell.
  return (
    <Suspense fallback={<Skeleton className="h-[60dvh] w-full" />}>
      <ProfileView />
    </Suspense>
  );
}
