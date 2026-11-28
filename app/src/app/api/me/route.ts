import { z } from "zod";

import { assertOpen, isClosed } from "@/lib/server/accounts";
import { isModerator } from "@/lib/server/curation";
import { assertSameOrigin, fail, readBody, requireWallet, route } from "@/lib/server/api";
import { query } from "@/lib/server/db";
import { getProfileDto, listFollowing, saveProfile } from "@/lib/server/profiles";
import { getSessionWallet } from "@/lib/server/session";
import { isValidKey } from "@/lib/server/storage";

/** The signed-in wallet's own profile and the wallets it follows. */
export const GET = route(async () => {
  const wallet = await getSessionWallet();
  if (!wallet) return Response.json({ wallet: null });
  const [profile, following, closed, moderator, stories] = await Promise.all([
    getProfileDto(wallet),
    listFollowing(wallet),
    isClosed(wallet),
    isModerator(wallet),
    query<{ total: number | string }>("select count(*) as total from stories where creator = $1", [wallet]),
  ]);
  return Response.json({
    wallet,
    profile,
    following,
    closed,
    moderator,
    storiesPosted: Number(stories[0]?.total ?? 0),
  });
});

const Body = z.object({
  displayName: z.string().trim().max(40).nullable().optional(),
  bio: z.string().trim().max(240).nullable().optional(),
  avatarKey: z.string().refine(isValidKey, "invalid media key").nullable().optional(),
  // Web links only: anything else (`javascript:`, `data:`) has no business in an href.
  links: z
    .array(
      z
        .url()
        .max(200)
        .refine((link) => /^https?:\/\//i.test(link), "links must start with http:// or https://"),
    )
    .max(4)
    .optional(),
});

/** Updates the off-chain part of the profile and refreshes the username from the chain. */
export const PUT = route(async (request: Request) => {
  assertSameOrigin(request);
  const wallet = await requireWallet();
  await assertOpen(wallet);
  const edit = await readBody(request, Body);
  if (edit.avatarKey) {
    const owned = await query(
      "select 1 as yes from media where key = $1 and owner = $2 and visibility = 'public'",
      [edit.avatarKey, wallet],
    );
    if (owned.length === 0) fail(400, "Unknown avatar file.");
  }
  await saveProfile(wallet, edit);
  return Response.json({ profile: await getProfileDto(wallet) });
});
