import { getMediaRow, serveLocalFile } from "@/lib/server/media";
import { verifyScope } from "@/lib/server/signing";
import { isValidKey } from "@/lib/server/storage";

/**
 * Private files of the local storage driver (gated stories, promise proofs).
 * Reachable only with a signed, expiring link that the server issues after it checked that
 * the viewer may see the file.
 */
export async function GET(
  request: Request,
  ctx: RouteContext<"/api/media/private/[...key]">,
): Promise<Response> {
  const key = (await ctx.params).key.join("/");
  const params = new URL(request.url).searchParams;
  if (!isValidKey(key) || !verifyScope(`read:${key}`, params.get("exp"), params.get("sig"))) {
    return new Response("Forbidden", { status: 403 });
  }
  const row = await getMediaRow(key);
  if (!row || row.visibility !== "private") return new Response("Not found", { status: 404 });
  return serveLocalFile(request, row, "private, no-store");
}
