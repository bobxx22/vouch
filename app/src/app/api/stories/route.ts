import { z } from "zod";

import {
  assertSameOrigin,
  fail,
  parseAddress,
  readBody,
  requireWallet,
  route,
} from "@/lib/server/api";
import { getPost } from "@/lib/server/chain";
import { queryOne } from "@/lib/server/db";
import { getMediaRow } from "@/lib/server/media";
import { getSessionWallet } from "@/lib/server/session";
import { isValidKey } from "@/lib/server/storage";
import { createStory, listStories, storyTray } from "@/lib/server/stories";

/**
 * `?creator=<wallet>` lists one creator's active stories as the current viewer may see them
 * (locked ones carry only a blurred preview). Without it, returns the story tray.
 */
export const GET = route(async (request: Request) => {
  const viewer = await getSessionWallet();
  const creator = new URL(request.url).searchParams.get("creator");
  if (creator) {
    return Response.json({ stories: await listStories(parseAddress(creator, "creator"), viewer) });
  }
  return Response.json({ tray: await storyTray(viewer) });
});

const Body = z
  .object({
    kind: z.enum(["image", "video", "text"]),
    mediaKey: z.string().refine(isValidKey, "invalid media key").optional(),
    // Small blurred thumbnail produced in the browser; shown to viewers who are locked out.
    preview: z
      .string()
      .max(8000)
      .regex(/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/)
      .optional(),
    body: z.string().trim().max(280).optional(),
    background: z.string().max(40).optional(),
    access: z.enum(["public", "followers", "supporters", "post_donors"]),
    minSupport: z
      .string()
      .regex(/^\d{1,18}$/)
      .optional(),
    post: z.string().optional(),
  })
  .refine((story) => (story.kind === "text" ? Boolean(story.body) : Boolean(story.mediaKey)), {
    message: "A story needs media or text.",
  });

export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const creator = await requireWallet();
  const story = await readBody(request, Body);

  const active = await queryOne<{ total: number | string }>(
    "select count(*) as total from stories where creator = $1 and expires_at > now()",
    [creator],
  );
  if (Number(active?.total ?? 0) >= 30) fail(429, "That is a lot of stories for one day. Delete one first.");

  if (story.mediaKey) {
    const media = await getMediaRow(story.mediaKey);
    if (!media || media.owner !== creator || media.visibility !== "private") {
      fail(400, "Unknown media file.");
    }
  }
  if (story.access === "supporters" && BigInt(story.minSupport ?? "0") <= 0n) {
    fail(400, "Set the support a viewer needs to unlock this story.");
  }
  if (story.access === "post_donors") {
    const post = await getPost(parseAddress(story.post, "post"));
    if (!post || post.post.creator !== creator) fail(400, "Pick one of your own posts.");
  }

  const id = await createStory(creator, {
    ...story,
    minSupport: story.access === "supporters" ? story.minSupport : "0",
    post: story.access === "post_donors" ? story.post : undefined,
  });
  return Response.json({ id });
});
