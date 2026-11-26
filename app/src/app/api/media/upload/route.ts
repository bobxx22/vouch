import { fail, route } from "@/lib/server/api";
import { getMediaRow } from "@/lib/server/media";
import { verifyScope } from "@/lib/server/signing";
import { isValidKey, storageDriver, writeLocalFile } from "@/lib/server/storage";

/**
 * Upload endpoint of the local storage driver. The signed query string was issued by
 * `/api/media/upload-url` for exactly this key, so no session is needed here.
 */
export const PUT = route(async (request: Request) => {
  if (storageDriver() !== "local") fail(404, "Not found.");
  const params = new URL(request.url).searchParams;
  const key = params.get("key") ?? "";
  const visibility = params.get("visibility");
  if (!isValidKey(key) || (visibility !== "public" && visibility !== "private")) {
    fail(400, "Invalid upload target.");
  }
  if (!verifyScope(`upload:${visibility}:${key}`, params.get("exp"), params.get("sig"))) {
    fail(403, "This upload link has expired.");
  }

  const row = await getMediaRow(key);
  if (!row || row.visibility !== visibility) fail(404, "Unknown upload.");

  // Decide from the declared length, before any of the body is buffered.
  const declared = Number(request.headers.get("content-length"));
  if (!Number.isFinite(declared) || declared <= 0 || declared > Number(row.size_bytes) + 1024) {
    fail(413, "File size does not match the declared size.");
  }

  const data = new Uint8Array(await request.arrayBuffer());
  if (data.length === 0 || data.length > Number(row.size_bytes) + 1024) {
    fail(400, "File size does not match the declared size.");
  }
  await writeLocalFile(visibility, key, data);
  return Response.json({ key });
});
