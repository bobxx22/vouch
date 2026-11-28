import { assertSameOrigin, route } from "@/lib/server/api";
import { endStreamerSession, startStreamerSession } from "@/lib/server/streamer";

/**
 * Streamer mode for this browser. `POST` starts it with a new secret (earlier pseudonyms stop
 * working); `DELETE` ends it and deletes every pseudonym it made. No wallet is involved.
 */
export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  await startStreamerSession(request);
  return Response.json({ on: true });
});

export const DELETE = route(async (request: Request) => {
  assertSameOrigin(request);
  const removed = await endStreamerSession();
  return Response.json({ on: false, removed });
});
