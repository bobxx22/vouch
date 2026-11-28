import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useRef } from "react";

import type { RealtimeEvent } from "@/lib/shared/realtime";

/**
 * Listening to Supabase Realtime Broadcast with the anonymous key. Events are hints to refetch
 * (see `lib/shared/realtime.ts`). Without the public Supabase keys in the build (local
 * development) nothing connects and nothing is logged: the pages keep their periodic refetch.
 */

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const REALTIME_ENABLED = Boolean(URL && KEY);

let client: Promise<SupabaseClient | null> | null = null;

function getClient(): Promise<SupabaseClient | null> {
  if (!REALTIME_ENABLED) return Promise.resolve(null);
  // The library loads only where live updates are on.
  client ??= import("@supabase/supabase-js")
    .then(({ createClient }) =>
      createClient(URL!, KEY!, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      }),
    )
    .catch(() => null);
  return client;
}

/**
 * Calls `onHint` for each event on a channel while the component is mounted. `channel` may be
 * `null` (nothing to listen to yet).
 */
export function useRealtime(channel: string | null, onHint: (event: RealtimeEvent) => void): void {
  const latest = useRef(onHint);
  useEffect(() => {
    latest.current = onHint;
  });

  useEffect(() => {
    if (!channel || !REALTIME_ENABLED) return;
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    void getClient().then((supabase) => {
      if (!supabase || cancelled) return;
      const subscription = supabase
        .channel(channel, { config: { broadcast: { self: false } } })
        .on("broadcast", { event: "*" }, (message: { event: string }) => {
          latest.current(message.event as RealtimeEvent);
        })
        .subscribe();
      cleanup = () => void supabase.removeChannel(subscription);
    });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [channel]);
}
