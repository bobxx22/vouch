import "server-only";

import type { RealtimeHint } from "@/lib/shared/realtime";

import { SUPABASE_SERVICE_KEY, SUPABASE_URL } from "./env";

/**
 * Sends hints to Supabase Realtime Broadcast through its REST endpoint, with the service key,
 * on the server only. Browsers listen on public channels with the anonymous key and refetch
 * what changed; no table is exposed through Realtime. Without Supabase (local development)
 * this does nothing and the pages fall back to their periodic refetch.
 */
export async function broadcast(hints: RealtimeHint[]): Promise<void> {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY || hints.length === 0) return;
  const unique = [...new Map(hints.map((hint) => [`${hint.channel}|${hint.event}`, hint])).values()];
  try {
    await fetch(`${SUPABASE_URL}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_SERVICE_KEY,
        authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        messages: unique.map((hint) => ({
          topic: hint.channel,
          event: hint.event,
          payload: {},
          private: false,
        })),
      }),
      signal: AbortSignal.timeout(3_000),
    });
  } catch {
    // A missed hint costs a few seconds: the pages refetch on their own as well.
  }
}
