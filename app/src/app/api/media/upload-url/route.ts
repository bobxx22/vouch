import { z } from "zod";

import { assertSameOrigin, readBody, requireWallet, route } from "@/lib/server/api";
import { startUpload } from "@/lib/server/media";

const Body = z.object({
  contentType: z.string().max(100),
  size: z.number().int().positive(),
  visibility: z.enum(["public", "private"]),
});

/**
 * Step one of an upload: the signed-in wallet declares a file and gets back a short-lived
 * target to `PUT` the bytes to (Supabase Storage in the cloud, this server in development).
 */
export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const wallet = await requireWallet();
  const { contentType, size, visibility } = await readBody(request, Body);
  return Response.json(await startUpload(wallet, contentType, size, visibility));
});
