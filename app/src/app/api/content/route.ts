import { z } from "zod";

import { assertSameOrigin, fail, readBody, requireWallet, route } from "@/lib/server/api";
import { query } from "@/lib/server/db";
import { saveContent } from "@/lib/server/posts";
import { isValidKey } from "@/lib/server/storage";
import { hashContent, toHex } from "@/lib/shared/content";

const Body = z.object({
  description: z.string().max(4000),
  media: z
    .array(
      z.object({
        key: z.string().refine(isValidKey, "invalid media key"),
        kind: z.enum(["image", "video"]),
        width: z.number().int().positive().max(20000).optional(),
        height: z.number().int().positive().max(20000).optional(),
      }),
    )
    .max(6),
});

/**
 * Stores the off-chain part of a post before the creator signs the transaction.
 *
 * The response carries the SHA-256 the creator must commit to on-chain. The feed later joins
 * post accounts with content by that hash, so there is nothing to "link" after the transaction
 * and no way to attach content to a post whose creator did not commit to it.
 */
export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const wallet = await requireWallet();
  const body = await readBody(request, Body);

  // Media must have been uploaded by the same wallet, into public storage.
  for (const item of body.media) {
    const owned = await query(
      "select 1 as yes from media where key = $1 and owner = $2 and visibility = 'public'",
      [item.key, wallet],
    );
    if (owned.length === 0) fail(400, "Unknown media file.");
  }

  const contentHash = toHex(
    hashContent({
      description: body.description,
      media: body.media.map((item) => ({ ...item, url: "" })),
    }),
  );
  // Stored form: the hashed fields plus image dimensions (layout hints, not part of the hash).
  await saveContent(wallet, contentHash, {
    description: body.description.trim(),
    media: body.media,
  });
  return Response.json({ contentHash });
});
