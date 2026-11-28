import { z } from "zod";

import { assertSameOrigin, readBody, route } from "@/lib/server/api";
import { pseudonymsFor } from "@/lib/server/streamer";
import { PSEUDONYMS_PER_REQUEST } from "@/lib/shared/streamer";

const Body = z.object({
  targets: z.array(z.string().max(64)).min(1).max(PSEUDONYMS_PER_REQUEST),
});

/** Pseudonyms for the profile and post pages one screen links to, in one request. */
export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const { targets } = await readBody(request, Body);
  return Response.json({ links: await pseudonymsFor(targets) });
});
