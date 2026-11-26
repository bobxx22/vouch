/**
 * Draws the app icons (PNG) from the same two slanted bars as the wordmark.
 *
 *   pnpm script make-icons
 *
 * No image library: the mark is two parallelograms, so a small supersampling rasteriser and
 * a hand-written PNG encoder are enough. The output is committed; rerun only when the mark changes.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";

type Point = [number, number];
type Rgb = [number, number, number];

/** The mark in the wordmark's 30 x 26 coordinate space. */
const VIEW: Point = [30, 26];
const LEFT_BAR: Point[] = [
  [0, 0],
  [8, 0],
  [15.2, 26],
  [7.2, 26],
];
const RIGHT_BAR: Point[] = [
  [22, 0],
  [30, 0],
  [22.8, 26],
  [14.8, 26],
];

const BACKGROUND: Rgb = [0x04, 0x04, 0x07];
const PURPLE: Rgb = [0x99, 0x45, 0xff];
const GREEN: Rgb = [0x14, 0xf1, 0x95];
const WHITE: Rgb = [0xff, 0xff, 0xff];

function inside(point: Point, polygon: Point[]): boolean {
  let result = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]!;
    const [xj, yj] = polygon[j]!;
    if (yi > point[1] !== yj > point[1] && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi) {
      result = !result;
    }
  }
  return result;
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** Colour of the mark at a point in view coordinates, or `null` outside of it. */
function markColor(point: Point): Rgb | null {
  if (inside(point, RIGHT_BAR)) return WHITE;
  if (inside(point, LEFT_BAR)) {
    // Same diagonal purple-to-green gradient as the wordmark.
    const t = (point[0] * VIEW[0] + point[1] * VIEW[1]) / (VIEW[0] ** 2 + VIEW[1] ** 2);
    return mix(PURPLE, GREEN, Math.min(1, Math.max(0, t)));
  }
  return null;
}

/** RGBA pixels of a square icon; `coverage` is the share of the width the mark takes. */
function render(size: number, coverage: number, transparent = false): Buffer {
  const samples = 4;
  const scale = (size * coverage) / VIEW[0];
  const offsetX = (size - VIEW[0] * scale) / 2;
  const offsetY = (size - VIEW[1] * scale) / 2;
  const pixels = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let covered = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const px = (x + (sx + 0.5) / samples - offsetX) / scale;
          const py = (y + (sy + 0.5) / samples - offsetY) / scale;
          const color = markColor([px, py]);
          if (color) {
            r += color[0];
            g += color[1];
            b += color[2];
            covered += 1;
          } else if (!transparent) {
            r += BACKGROUND[0];
            g += BACKGROUND[1];
            b += BACKGROUND[2];
          }
        }
      }
      const total = samples * samples;
      const index = (y * size + x) * 4;
      if (transparent) {
        pixels[index] = covered ? Math.round(r / covered) : 0;
        pixels[index + 1] = covered ? Math.round(g / covered) : 0;
        pixels[index + 2] = covered ? Math.round(b / covered) : 0;
        pixels[index + 3] = Math.round((covered / total) * 255);
      } else {
        pixels[index] = Math.round(r / total);
        pixels[index + 1] = Math.round(g / total);
        pixels[index + 2] = Math.round(b / total);
        pixels[index + 3] = 255;
      }
    }
  }
  return pixels;
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([length, body, checksum]);
}

function encodePng(size: number, rgba: Buffer): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  // Each scanline starts with a filter byte (0 = none).
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const outputs: { file: string; size: number; coverage: number; transparent?: boolean }[] = [
  { file: "public/icon-192.png", size: 192, coverage: 0.56 },
  { file: "public/icon-512.png", size: 512, coverage: 0.56 },
  // Maskable icons are cropped to a circle or squircle: keep the mark inside the safe zone.
  { file: "public/icon-maskable-512.png", size: 512, coverage: 0.42 },
  { file: "src/app/apple-icon.png", size: 180, coverage: 0.56 },
  { file: "src/app/icon.png", size: 96, coverage: 0.8, transparent: true },
];

for (const output of outputs) {
  const target = path.join(process.cwd(), output.file);
  mkdirSync(path.dirname(target), { recursive: true });
  const png = encodePng(output.size, render(output.size, output.coverage, output.transparent));
  writeFileSync(target, png);
  console.log(`${output.file}  ${output.size}px  ${png.length} bytes`);
}
