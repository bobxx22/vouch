import { isAddress } from "@solana/kit";

import { profileCard } from "@/lib/server/card";
import { resolveUsername } from "@/lib/server/chain";
import { getProfileDto } from "@/lib/server/profiles";

/** Preview picture of a creator: used as the icon of their tip Blink. */
export async function GET(_request: Request, ctx: RouteContext<"/api/card/profile/[handle]">) {
  const handle = decodeURIComponent((await ctx.params).handle).replace(/^@/, "");
  const wallet = isAddress(handle) ? handle : await resolveUsername(handle.toLowerCase());
  if (!wallet) return new Response("Not found", { status: 404 });
  const profile = await getProfileDto(wallet);
  if (!profile.onChain) return new Response("Not found", { status: 404 });
  return profileCard(profile);
}
