import type { Metadata } from "next";

import { ModerationView } from "@/components/settings/moderation";

export const metadata: Metadata = {
  title: "Reports",
  robots: { index: false, follow: false },
};

/** Reports for the moderator; everyone else is told it is not theirs to see. */
export default function ModerationPage() {
  return <ModerationView />;
}
