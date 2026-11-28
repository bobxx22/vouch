/**
 * Live updates through Supabase Realtime Broadcast: the channels and what their events mean.
 *
 * An event is only a hint that something changed ("refresh this"), never the data itself: the
 * browser refetches from the API, and money is always read from the chain. Channels are public
 * (anyone may listen), so a payload carries nothing but the event name.
 */
export const CHANNELS = {
  /** Any money moved: open cards, the live column. */
  feed: "vouch:feed",
  /** One post: its money, comments, status. */
  post: (address: string) => `vouch:post:${address}`,
  /** One wallet: a new notification. */
  wallet: (address: string) => `vouch:wallet:${address}`,
} as const;

export type RealtimeEvent = "money" | "comment" | "status" | "notification";

export type RealtimeHint = { channel: string; event: RealtimeEvent };
