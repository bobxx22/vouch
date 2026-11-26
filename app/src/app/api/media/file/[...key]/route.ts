import { getMediaRow, serveLocalFile } from "@/lib/server/media";
import { isValidKey } from "@/lib/server/storage";

/** Public files of the local storage driver (post media, avatars). */
export async function GET(
  request: Request,
  ctx: RouteContext<"/api/media/file/[...key]">,
): Promise<Response> {
  const key = (await ctx.params).key.join("/");
  if (!isValidKey(key)) return new Response("Not found", { status: 404 });
  const row = await getMediaRow(key);
  if (!row || row.visibility !== "public") return new Response("Not found", { status: 404 });
  return serveLocalFile(request, row, "public, max-age=31536000, immutable");
}
