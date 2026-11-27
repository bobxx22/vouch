import { uploadFile } from "./api";
import { getT } from "./i18n";

/**
 * Browser-side media handling: shrink pictures before upload, read dimensions, and make the
 * tiny blurred previews that stand in for locked stories.
 */

const MAX_IMAGE_EDGE = 1600;
const JPEG_QUALITY = 0.86;

/** A file that cannot be used, with a message written for the person who picked it. */
export class MediaError extends Error {}

export type PreparedMedia = {
  blob: Blob;
  kind: "image" | "video";
  width?: number;
  height?: number;
};

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new MediaError(getT().errors.cannotEncode))),
      type,
      quality,
    );
  });
}

function draw(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new MediaError(getT().errors.noCanvas);
  context.drawImage(source, 0, 0, width, height);
  return canvas;
}

/** Downscales large pictures to a JPEG; leaves GIFs (animation) and videos untouched. */
export async function prepareMedia(file: File): Promise<PreparedMedia> {
  if (file.type.startsWith("video/")) {
    const size = await videoSize(file).catch(() => undefined);
    return { blob: file, kind: "video", ...size };
  }
  if (!file.type.startsWith("image/")) throw new MediaError(getT().errors.notMedia);
  const bitmap = await createImageBitmap(file);
  try {
    if (file.type === "image/gif") {
      return { blob: file, kind: "image", width: bitmap.width, height: bitmap.height };
    }
    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);
    const blob = await canvasToBlob(draw(bitmap, width, height), "image/jpeg", JPEG_QUALITY);
    return { blob, kind: "image", width, height };
  } finally {
    bitmap.close();
  }
}

function loadVideo(source: Blob): Promise<{ video: HTMLVideoElement; release: () => void }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(source);
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = url;
    const release = () => URL.revokeObjectURL(url);
    video.addEventListener("loadeddata", () => resolve({ video, release }), { once: true });
    video.addEventListener(
      "error",
      () => {
        release();
        reject(new MediaError(getT().errors.badVideo));
      },
      { once: true },
    );
  });
}

async function videoSize(file: Blob): Promise<{ width: number; height: number }> {
  const { video, release } = await loadVideo(file);
  const size = { width: video.videoWidth, height: video.videoHeight };
  release();
  return size;
}

/**
 * A very small, heavily blurred JPEG as a data URL (about 1-2 KB). It is all that viewers
 * without access ever receive of a gated story, so it must not be recognisable in detail.
 */
export async function blurPreview(media: PreparedMedia): Promise<string | undefined> {
  try {
    let source: CanvasImageSource;
    let width: number;
    let height: number;
    let cleanup = () => {};
    if (media.kind === "video") {
      const { video, release } = await loadVideo(media.blob);
      source = video;
      width = video.videoWidth;
      height = video.videoHeight;
      cleanup = release;
    } else {
      const bitmap = await createImageBitmap(media.blob);
      source = bitmap;
      width = bitmap.width;
      height = bitmap.height;
      cleanup = () => bitmap.close();
    }
    const scale = 20 / Math.max(width, height);
    const canvas = draw(source, Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
    cleanup();
    return canvas.toDataURL("image/jpeg", 0.5);
  } catch {
    return undefined;
  }
}

/** Prepares and uploads a picture or video; returns what a post or story needs to reference it. */
export async function uploadMedia(file: File, visibility: "public" | "private") {
  const prepared = await prepareMedia(file);
  const uploaded = await uploadFile(prepared.blob, visibility);
  return { ...uploaded, prepared };
}
