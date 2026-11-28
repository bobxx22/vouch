"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";

import { useSession } from "@/lib/client/hooks";
import { useRealtime } from "@/lib/client/realtime";
import { CHANNELS } from "@/lib/shared/realtime";

/** Refetching the whole feed is not free; hints within this window are folded into one. */
const FEED_THROTTLE_MS = 4_000;

/**
 * App-wide live updates: money moving anywhere refreshes the feed's open cards and the live
 * column; a notification for the signed-in wallet refreshes its bell. Renders nothing.
 */
export function RealtimeSync() {
  const queryClient = useQueryClient();
  const session = useSession();
  const last = useRef(0);

  useRealtime(CHANNELS.feed, () => {
    const now = Date.now();
    if (now - last.current < FEED_THROTTLE_MS) return;
    last.current = now;
    void queryClient.invalidateQueries({ queryKey: ["feed"] });
    void queryClient.invalidateQueries({ queryKey: ["live"] });
  });

  useRealtime(session.wallet ? CHANNELS.wallet(session.wallet) : null, () => {
    void queryClient.invalidateQueries({ queryKey: ["notifications"] });
  });

  return null;
}
