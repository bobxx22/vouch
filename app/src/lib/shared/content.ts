import { sha256 } from "@noble/hashes/sha2.js";

import type { PostContent } from "./types";

/**
 * Canonical encoding of a post's off-chain content.
 *
 * The creator's transaction commits to `sha256(canonicalContent(content))`. The server stores
 * the content under that hash, so anyone can check that what the app shows is what the creator
 * signed for: fetch the content, hash it, compare with `content_hash` in the post account.
 */
export function canonicalContent(content: PostContent): string {
  return JSON.stringify({
    description: content.description.trim(),
    media: content.media.map((item) => ({ key: item.key, kind: item.kind })),
  });
}

export function hashContent(content: PostContent): Uint8Array {
  return sha256(new TextEncoder().encode(canonicalContent(content)));
}

export function toHex(bytes: ArrayLike<number>): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += bytes[i]!.toString(16).padStart(2, "0");
  return out;
}

export function fromHex(hex: string): Uint8Array {
  const clean = hex.length % 2 === 0 ? hex : `0${hex}`;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export async function sha256OfBlob(blob: Blob): Promise<Uint8Array> {
  return sha256(new Uint8Array(await blob.arrayBuffer()));
}
