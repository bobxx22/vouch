"use client";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { AppLink } from "@/components/ui/sensitive";
import { useT } from "@/lib/client/i18n";

/**
 * What a streamer-mode pseudonym shows when it does not open: unknown, expired, turned off, or
 * opened in another browser. Always exactly this, with nothing about the page it stood for.
 */
export function LinkExpired() {
  const t = useT();
  return (
    <EmptyState
      title={t.streamer.expiredTitle}
      action={
        <AppLink href="/" className="rounded-full">
          <Button variant="secondary" tabIndex={-1}>
            {t.common.backToFeed}
          </Button>
        </AppLink>
      }
    >
      {t.streamer.expiredBody}
    </EmptyState>
  );
}
