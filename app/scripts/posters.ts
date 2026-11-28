/**
 * Generated pictures for the demo data: posters and avatars drawn pixel by pixel in the
 * palette of the app (a dark stage, purple, green and magenta light). No photo or third-party
 * image is used anywhere in the seed data.
 */
import { encodePng } from "./png";

export type Rgb = [number, number, number];
export type Motif = "wheel" | "waves" | "hills" | "grid" | "rays";

export const PURPLE: Rgb = [0x99, 0x45, 0xff];
export const GREEN: Rgb = [0x14, 0xf1, 0x95];
export const MAGENTA: Rgb = [0xdc, 0x1f, 0xff];
export const GOLD: Rgb = [0xff, 0xc2, 0x4b];
export const BLUE: Rgb = [0x66, 0x93, 0xf7];

const clamp = (value: number) => Math.max(0, Math.min(255, value));
const smooth = (edge0: number, edge1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** A poster: a dark stage, two soft lights and one motif that says what the post is about. */
export function poster(motif: Motif, width: number, height: number, first: Rgb, second: Rgb): Buffer {
  const pixels = Buffer.alloc(width * height * 4);
  const short = Math.min(width, height);
  const cx = width / 2;
  const cy = height * (motif === "wheel" ? 0.5 : 0.42);
  const radius = short * 0.34;
  const horizon = height * 0.58;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const v = y / height;
      // The stage: near black with a breath of the first colour at the top.
      let color = mix([18, 10, 30], [3, 3, 6], v);
      // Two lights.
      const d1 = Math.hypot(u - 0.22, (v - 0.25) * (height / width));
      const d2 = Math.hypot(u - 0.82, (v - 0.78) * (height / width));
      color = mix(color, first, 0.55 * (1 - smooth(0, 0.62, d1)));
      color = mix(color, second, 0.45 * (1 - smooth(0, 0.58, d2)));

      if (motif === "wheel") {
        const dx = x - cx;
        const dy = y - cy;
        const r = Math.hypot(dx, dy);
        const angle = (Math.atan2(dy, dx) + Math.PI * 2) % (Math.PI * 2);
        const slice = Math.floor((angle / (Math.PI * 2)) * 8);
        const inside = 1 - smooth(radius - 1.5, radius + 1.5, r);
        if (inside > 0) {
          const tone = mix(first, second, slice / 7);
          const shade = slice % 2 === 0 ? 0.9 : 0.55;
          color = mix(color, mix([8, 8, 12], tone, shade), inside);
          // Hairlines between the slices.
          const edge = Math.abs(((angle / (Math.PI * 2)) * 8) % 1);
          const line = (1 - smooth(0, 0.012 * (radius / Math.max(r, 1)) * 8, Math.min(edge, 1 - edge))) * inside;
          color = mix(color, [0, 0, 0], line * 0.7);
        }
        // Rim and hub.
        const rim = 1 - smooth(2, 5, Math.abs(r - radius - 6));
        color = mix(color, [240, 240, 248], rim * 0.8);
        const hub = 1 - smooth(radius * 0.16 - 1.5, radius * 0.16 + 1.5, r);
        color = mix(color, [8, 8, 12], hub);
        // The pointer at the top.
        const py = cy - radius - 26;
        if (y > py - 2 && y < py + 30) {
          const half = (y - py) * 0.5;
          const pointer = 1 - smooth(half - 1, half + 1, Math.abs(x - cx));
          if (y < py + 28) color = mix(color, [255, 255, 255], pointer);
        }
      } else if (motif === "waves") {
        for (let line = 0; line < 9; line++) {
          const base = 0.36 + line * 0.055;
          const amplitude = 0.02 + 0.03 * Math.sin(line * 1.7 + 0.4);
          const yLine = (base + amplitude * Math.sin(u * Math.PI * (3 + line * 0.35) + line)) * height;
          const ink = 1 - smooth(1.2, 3.2, Math.abs(y - yLine));
          if (ink > 0) color = mix(color, mix(first, second, u), ink * (0.55 + line * 0.05));
        }
        // Drops.
        const column = Math.floor(u * 24);
        const phase = (column * 37) % 11;
        const drop = (v * 14 + phase / 11) % 1;
        if (v < 0.32 && drop < 0.06 && Math.abs(u * 24 - column - 0.5) < 0.04) {
          color = mix(color, [220, 230, 255], 0.5);
        }
      } else if (motif === "hills") {
        const sun = Math.hypot(u - 0.68, (v - 0.28) * (height / width));
        color = mix(color, GOLD, 0.9 * (1 - smooth(0.085, 0.095, sun)));
        color = mix(color, GOLD, 0.18 * (1 - smooth(0.1, 0.24, sun)));
        const ridges = [
          { base: 0.6, amp: 0.07, freq: 2.1, tone: mix(first, [10, 8, 20], 0.55) },
          { base: 0.7, amp: 0.05, freq: 3.3, tone: mix(second, [6, 10, 10], 0.65) },
          { base: 0.82, amp: 0.04, freq: 4.7, tone: [6, 6, 10] as Rgb },
        ];
        for (const ridge of ridges) {
          const top = ridge.base + ridge.amp * Math.sin(u * Math.PI * ridge.freq + ridge.freq);
          const cover = smooth(top - 0.002, top + 0.002, v);
          color = mix(color, ridge.tone, cover);
        }
        // A path up the hills.
        const pathX = 0.5 + (0.86 - v) * 0.4 * Math.sin(v * 9);
        if (v > 0.62 && Math.abs(u - pathX) < 0.004 + (v - 0.62) * 0.02) color = mix(color, [235, 235, 240], 0.55);
      } else if (motif === "grid") {
        if (y > horizon) {
          const depth = (y - horizon) / (height - horizon);
          const spread = (x - cx) / (depth * width + 1);
          const verticals = Math.abs(((spread * 10) % 1 + 1) % 1 - 0.5);
          const vLine = 1 - smooth(0.46, 0.5, 0.5 - verticals);
          const rows = Math.abs(((1 / (depth + 0.05)) % 1) - 0.5);
          const hLine = 1 - smooth(0.42, 0.5, 0.5 - rows);
          const glow = (1 - depth) * 0.3 + 0.25;
          color = mix(color, second, Math.max(vLine, hLine) * glow);
        }
        const halo = 1 - smooth(0, height * 0.08, Math.abs(y - horizon));
        color = mix(color, first, halo * 0.6);
        // A window with a cursor.
        const wx = Math.abs(x - cx) < width * 0.26;
        const wy = y > height * 0.18 && y < height * 0.46;
        if (wx && wy) {
          const border = Math.min(Math.abs(Math.abs(x - cx) - width * 0.26), Math.abs(y - height * 0.18), Math.abs(y - height * 0.46));
          color = mix(color, [10, 10, 16], 0.85);
          if (border < 2) color = mix(color, [200, 200, 220], 0.6);
          for (let row = 0; row < 4; row++) {
            const ly = height * (0.24 + row * 0.05);
            const lw = width * (0.08 + ((row * 7) % 5) * 0.04);
            if (Math.abs(y - ly) < 5 && x > cx - width * 0.22 && x < cx - width * 0.22 + lw) {
              color = mix(color, row === 3 ? GREEN : [200, 200, 215], 0.85);
            }
          }
        }
      } else {
        const band = u + v * 0.55;
        if (Math.floor(band * 6) % 2 === 0) color = mix(color, first, 0.35 * (1 - v) ** 1.4);
        const sun = Math.hypot(u - 0.66, (v - 0.32) * (height / width));
        color = mix(color, second, 0.85 * (1 - smooth(0.17, 0.18, sun)));
      }

      const index = (y * width + x) * 4;
      pixels[index] = clamp(Math.round(color[0]));
      pixels[index + 1] = clamp(Math.round(color[1]));
      pixels[index + 2] = clamp(Math.round(color[2]));
      pixels[index + 3] = 255;
    }
  }
  return encodePng(width, height, pixels);
}

/** An avatar: a disc of two colours split on the slant of the mark, with a soft light. */
export function avatar(size: number, first: Rgb, second: Rgb, angle: number): Buffer {
  const pixels = Buffer.alloc(size * size * 4);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size - 0.5;
      const v = y / size - 0.5;
      const along = u * cos + v * sin;
      let color = mix(first, second, smooth(-0.35, 0.35, along));
      // A band on the slant.
      const band = Math.abs(u * 0.95 - v * 0.3 + 0.05);
      color = mix(color, [255, 255, 255], 0.16 * (1 - smooth(0.04, 0.06, band)));
      const light = Math.hypot(u + 0.18, v + 0.22);
      color = mix(color, [255, 255, 255], 0.22 * (1 - smooth(0, 0.45, light)));
      const shadow = Math.hypot(u - 0.3, v - 0.35);
      color = mix(color, [0, 0, 0], 0.3 * (1 - smooth(0, 0.5, shadow)));
      const index = (y * size + x) * 4;
      pixels[index] = clamp(Math.round(color[0]));
      pixels[index + 1] = clamp(Math.round(color[1]));
      pixels[index + 2] = clamp(Math.round(color[2]));
      pixels[index + 3] = 255;
    }
  }
  return encodePng(size, size, pixels);
}
