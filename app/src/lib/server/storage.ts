import "server-only";

import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { APP_URL, LOCAL_DATA_DIR, SUPABASE_SERVICE_KEY, SUPABASE_URL } from "./env";
import { signScope } from "./signing";

/**
 * File storage with two drivers behind one interface:
 * - Supabase Storage (a public and a private bucket) when the service key is configured;
 * - a folder on disk for local development, served by `/api/media/*` routes.
 *
 * Private files (gated stories, promise proofs) are only reachable through short-lived signed
 * links that the server hands out after checking the viewer's rights.
 */

export type Visibility = "public" | "private";

export type UploadTarget = {
  /** Where the browser must `PUT` the file bytes. */
  url: string;
  headers: Record<string, string>;
};

const BUCKETS: Record<Visibility, string> = {
  public: "vouch-public",
  private: "vouch-private",
};

/** Accepted upload types with their size limits and file extensions. */
export const UPLOAD_TYPES: Record<string, { ext: string; maxBytes: number }> = {
  "image/jpeg": { ext: "jpg", maxBytes: 8 * 1024 * 1024 },
  "image/png": { ext: "png", maxBytes: 8 * 1024 * 1024 },
  "image/webp": { ext: "webp", maxBytes: 8 * 1024 * 1024 },
  "image/gif": { ext: "gif", maxBytes: 8 * 1024 * 1024 },
  "video/mp4": { ext: "mp4", maxBytes: 40 * 1024 * 1024 },
  "video/webm": { ext: "webm", maxBytes: 40 * 1024 * 1024 },
  "application/pdf": { ext: "pdf", maxBytes: 10 * 1024 * 1024 },
};

const KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9/_.-]{0,200}$/;

export function isValidKey(key: string): boolean {
  return KEY_PATTERN.test(key) && !key.includes("..");
}

// ---------------------------------------------------------------------------
// Supabase driver
// ---------------------------------------------------------------------------

const globalForStorage = globalThis as unknown as {
  __vouchSupabase?: SupabaseClient;
  __vouchBuckets?: Promise<void>;
};

function supabase(): SupabaseClient | undefined {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) return undefined;
  globalForStorage.__vouchSupabase ??= createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return globalForStorage.__vouchSupabase;
}

async function ensureBuckets(client: SupabaseClient): Promise<void> {
  globalForStorage.__vouchBuckets ??= (async () => {
    for (const visibility of ["public", "private"] as const) {
      // The bucket enforces what the upload route promises: a signed upload link cannot be
      // used for a bigger file or another type than the ones the app accepts.
      const { error } = await client.storage.createBucket(BUCKETS[visibility], {
        public: visibility === "public",
        fileSizeLimit: Math.max(...Object.values(UPLOAD_TYPES).map((type) => type.maxBytes)),
        allowedMimeTypes: Object.keys(UPLOAD_TYPES),
      });
      if (error && !/already exists/i.test(error.message)) throw error;
    }
  })().catch((error) => {
    globalForStorage.__vouchBuckets = undefined;
    throw error;
  });
  return globalForStorage.__vouchBuckets;
}

export function storageDriver(): "supabase" | "local" {
  return supabase() ? "supabase" : "local";
}

// ---------------------------------------------------------------------------
// Local driver
// ---------------------------------------------------------------------------

function localPath(visibility: Visibility, key: string): string {
  return path.join(LOCAL_DATA_DIR, "media", visibility, ...key.split("/"));
}

export async function writeLocalFile(
  visibility: Visibility,
  key: string,
  data: Uint8Array,
): Promise<void> {
  const file = localPath(visibility, key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, data);
}

export async function readLocalFile(
  visibility: Visibility,
  key: string,
): Promise<{ data: Buffer; size: number } | undefined> {
  try {
    const file = localPath(visibility, key);
    const info = await stat(file);
    return { data: await readFile(file), size: info.size };
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// Interface
// ---------------------------------------------------------------------------

/** Where the browser should upload a new file. Valid for a few minutes. */
export async function createUploadTarget(
  visibility: Visibility,
  key: string,
  contentType: string,
): Promise<UploadTarget> {
  const client = supabase();
  if (client) {
    await ensureBuckets(client);
    const { data, error } = await client.storage.from(BUCKETS[visibility]).createSignedUploadUrl(key);
    if (error) throw error;
    return { url: data.signedUrl, headers: { "content-type": contentType, "x-upsert": "false" } };
  }
  const query = signScope(`upload:${visibility}:${key}`, 10 * 60);
  return {
    url: `/api/media/upload?visibility=${visibility}&key=${encodeURIComponent(key)}&${query}`,
    headers: { "content-type": contentType },
  };
}

/** Stable URL of a public file. */
export function publicUrl(key: string): string {
  if (SUPABASE_URL && SUPABASE_SERVICE_KEY) {
    return `${SUPABASE_URL}/storage/v1/object/public/${BUCKETS.public}/${key}`;
  }
  return `/api/media/file/${key}`;
}

/** Absolute URL of a public file, for places that need one (Blink icons, Open Graph). */
export function absolutePublicUrl(key: string): string {
  const url = publicUrl(key);
  return url.startsWith("http") ? url : `${APP_URL}${url}`;
}

/**
 * Removes files for good. A file that is already gone is not an error (so a deletion can be
 * repeated); a storage call that fails is, because the caller must not forget files that are
 * still there.
 */
export async function deleteFiles(files: { key: string; visibility: Visibility }[]): Promise<void> {
  const valid = files.filter((file) => isValidKey(file.key));
  if (valid.length === 0) return;

  const client = supabase();
  if (client) {
    for (const visibility of ["public", "private"] as const) {
      const keys = valid.filter((file) => file.visibility === visibility).map((file) => file.key);
      for (let start = 0; start < keys.length; start += 100) {
        const { error } = await client.storage
          .from(BUCKETS[visibility])
          .remove(keys.slice(start, start + 100));
        if (error) throw error;
      }
    }
    return;
  }
  await Promise.all(
    valid.map((file) => rm(localPath(file.visibility, file.key), { force: true })),
  );
}

/** Short-lived link to a private file. Only call after checking the viewer may see it. */
export async function signedUrl(key: string, expiresInSecs = 300): Promise<string> {
  const client = supabase();
  if (client) {
    const { data, error } = await client.storage
      .from(BUCKETS.private)
      .createSignedUrl(key, expiresInSecs);
    if (error) throw error;
    return data.signedUrl;
  }
  return `/api/media/private/${key}?${signScope(`read:${key}`, expiresInSecs)}`;
}
