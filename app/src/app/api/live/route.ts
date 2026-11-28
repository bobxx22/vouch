import { route } from "@/lib/server/api";
import { liveMoneyEvents } from "@/lib/server/discover";

/** The latest contributions and tips on-chain, for the feed's right column. Public data. */
export const GET = route(async () =>
  Response.json({ events: await liveMoneyEvents() }, { headers: { "cache-control": "no-store" } }),
);
