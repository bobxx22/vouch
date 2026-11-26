import "server-only";

import { randomUUID } from "node:crypto";

import type { Address } from "@solana/kit";

import { fail } from "./api";
import { query, queryOne } from "./db";
import {
  createUploadTarget,
  publicUrl,
  readLocalFile,
  type UploadTarget,
  type Visibility,
} from "./storage";

const MB = 1024 * 1024;
/** Uploads one wallet may start per day: plenty for posts and stories, not a free file host. */
const UPLOADS_PER_DAY = 120;
const BYTES_PER_DAY = 400 * MB;

/** Accepted upload types with their size limits and file extensions. */
const TYPES: Record<string, { ext: string; maxBytes: number }> = {
  "image/jpeg": { ext: "jpg", maxBytes: 8 * MB },
  "image/png": { ext: "png", maxBytes: 8 * MB },
  "image/webp": { ext: "webp", maxBytes: 8 * MB },
  "image/gif": { ext: "gif", maxBytes: 8 * MB },
  "video/mp4": { ext: "mp4", maxBytes: 40 * MB },
  "video/webm": { ext: "webm", maxBytes: 40 * MB },
  "application/pdf": { ext: "pdf", maxBytes: 10 * MB },
};

export type NewUpload = {
  key: string;
  /** Final URL for public files; private files are only reachable through signed links. */
  url: string | null;
  upload: UploadTarget;
};

/** Registers a file the wallet is about to upload and returns where to send the bytes. */
export async function startUpload(
  owner: Address,
  contentType: string,
  sizeBytes: number,
  visibility: Visibility,
): Promise<NewUpload> {
  const type = TYPES[contentType];
  if (!type) fail(400, "This file type is not supported.");
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) fail(400, "Empty file.");
  if (sizeBytes > type.maxBytes) {
    fail(400, `File is too large (max ${Math.round(type.maxBytes / MB)} MB).`);
  }

  const usage = await queryOne<{ files: number | string; bytes: number | string | null }>(
    "select count(*) as files, sum(size_bytes) as bytes from media where owner = $1 and created_at > now() - interval '1 day'",
    [owner],
  );
  if (
    Number(usage?.files ?? 0) >= UPLOADS_PER_DAY ||
    Number(usage?.bytes ?? 0) + sizeBytes > BYTES_PER_DAY
  ) {
    fail(429, "Daily upload limit reached. Try again tomorrow.");
  }

  const key = `${owner}/${randomUUID()}.${type.ext}`;
  await query(
    "insert into media (key, owner, content_type, size_bytes, visibility) values ($1, $2, $3, $4, $5)",
    [key, owner, contentType, sizeBytes, visibility],
  );
  return {
    key,
    url: visibility === "public" ? publicUrl(key) : null,
    upload: await createUploadTarget(visibility, key, contentType),
  };
}

export type MediaRow = {
  key: string;
  owner: string;
  content_type: string;
  size_bytes: string | number;
  visibility: Visibility;
};

export function getMediaRow(key: string): Promise<MediaRow | undefined> {
  return queryOne<MediaRow>(
    "select key, owner, content_type, size_bytes, visibility from media where key = $1",
    [key],
  );
}

/**
 * Serves a file from the local storage driver, with HTTP range support so that browsers can
 * seek and stream video.
 */
export async function serveLocalFile(
  request: Request,
  row: MediaRow,
  cacheControl: string,
): Promise<Response> {
  const file = await readLocalFile(row.visibility, row.key);
  if (!file) return new Response("Not found", { status: 404 });

  const headers = new Headers({
    "content-type": row.content_type,
    "accept-ranges": "bytes",
    "cache-control": cacheControl,
    "x-content-type-options": "nosniff",
  });

  const range = request.headers.get("range");
  const match = range ? /^bytes=(\d*)-(\d*)$/.exec(range) : null;
  if (match && (match[1] || match[2])) {
    const size = file.size;
    let start = match[1] ? Number(match[1]) : size - Number(match[2]);
    let end = match[1] && match[2] ? Number(match[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(size - 1, end);
    if (start > end) {
      headers.set("content-range", `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }
    headers.set("content-range", `bytes ${start}-${end}/${size}`);
    headers.set("content-length", String(end - start + 1));
    return new Response(new Uint8Array(file.data.subarray(start, end + 1)), {
      status: 206,
      headers,
    });
  }

  headers.set("content-length", String(file.size));
  return new Response(new Uint8Array(file.data), { headers });
}
