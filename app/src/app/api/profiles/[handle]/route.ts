import { isAddress } from "@solana/kit";

import { fail, route } from "@/lib/server/api";
import { hasBlocked } from "@/lib/server/blocks";
import { resolveUsername } from "@/lib/server/chain";
import { getProfileDto, isFollowing } from "@/lib/server/profiles";
import { getSessionWallet } from "@/lib/server/session";

/** A profile by `@username` (resolved through the on-chain username record) or by wallet. */
export const GET = route(async (_request: Request, ctx: RouteContext<"/api/profiles/[handle]">) => {
  const handle = decodeURIComponent((await ctx.params).handle).replace(/^@/, "");
  const wallet = isAddress(handle) ? handle : await resolveUsername(handle.toLowerCase());
  if (!wallet) fail(404, "No such profile.");

  const viewer = await getSessionWallet();
  const other = Boolean(viewer && viewer !== wallet);
  const [profile, following, blocked] = await Promise.all([
    getProfileDto(wallet),
    other ? isFollowing(viewer!, wallet) : Promise.resolve(false),
    other ? hasBlocked(viewer!, wallet) : Promise.resolve(false),
  ]);
  return Response.json({ profile, following, blocked });
});
