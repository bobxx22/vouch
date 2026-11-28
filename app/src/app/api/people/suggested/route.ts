import { route } from "@/lib/server/api";
import { suggestedCreators } from "@/lib/server/discover";
import { getSessionWallet } from "@/lib/server/session";

/** Three creators the viewer does not follow yet, by their on-chain record. */
export const GET = route(async () =>
  Response.json({ people: await suggestedCreators(await getSessionWallet()) }),
);
