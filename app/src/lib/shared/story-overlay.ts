import { z } from "zod";

/**
 * Layers on top of a story: what the story editor makes and the story player shows.
 *
 * Positions are fractions of the 9:16 frame (x from the left edge, y from the top, both of the
 * layer's centre), so a layer lands in the same place on every screen size. `scale` multiplies
 * the layer's base size, `rotation` is in degrees.
 *
 * What is stored where:
 * - a photo or a gradient story is one picture: text, emoji, the clock and drawings are drawn
 *   into it when it is shared ("baked"), and only the interactive stickers stay layers;
 * - a video cannot be drawn into in the browser, so every layer of it stays a layer.
 *
 * The overlay of a gated story is handed out under exactly the same rule as its media: only
 * to viewers who may open the story. A locked viewer gets neither, so the text of a sticker or
 * a caption on a video never travels with the blurred preview.
 *
 * No browser or server imports: the editor, the player, the API route and the tests share it.
 */

export const OVERLAY_VERSION = 1;

/** Upper bounds, enforced by the API. */
export const MAX_LAYERS = 24;
export const MAX_TEXT_CHARS = 280;
export const MAX_URL_CHARS = 200;

/** Text colours: the brand colours, white and black. A layer can only use these. */
export const STORY_COLORS = [
  "#ffffff",
  "#000000",
  "#9945ff",
  "#14f195",
  "#dc1fff",
  "#c4a1ff",
  "#6693f7",
  "#ffc24b",
  "#ff5c7a",
] as const;
export type StoryColor = (typeof STORY_COLORS)[number];

/**
 * Type styles of a text layer. `size` is the base font size as a fraction of the frame's width;
 * `weight` and `family` decide the face. Letter spacing is left at zero on purpose: the canvas
 * that bakes a photo lays text out with the same metrics as the page only without it.
 */
export const STORY_FONTS = {
  sans: { family: "sans", weight: 500, size: 0.074, upper: false },
  light: { family: "sans", weight: 300, size: 0.086, upper: false },
  heavy: { family: "sans", weight: 800, size: 0.078, upper: false },
  mono: { family: "mono", weight: 500, size: 0.058, upper: true },
} as const;
export type StoryFont = keyof typeof STORY_FONTS;
export const STORY_FONT_KEYS = Object.keys(STORY_FONTS) as StoryFont[];

export const TEXT_ALIGNS = ["center", "left", "right"] as const;
export const TEXT_BACKINGS = ["none", "soft", "solid"] as const;

/** Backgrounds of a story without a photo: steps of the brand gradient. */
export const STORY_GRADIENTS = {
  solana: { stops: ["#9945ff", "#14f195"], angle: 135 },
  dusk: { stops: ["#dc1fff", "#9945ff"], angle: 160 },
  night: { stops: ["#1a0b33", "#000000"], angle: 180 },
  lagoon: { stops: ["#14f195", "#6693f7"], angle: 135 },
} as const;
export type StoryGradient = keyof typeof STORY_GRADIENTS;

const unit = z.number().finite();

const base = {
  id: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/),
  // A centre may sit a little outside the frame: a layer half off the edge is a choice.
  x: unit.min(-0.25).max(1.25),
  y: unit.min(-0.25).max(1.25),
  scale: unit.min(0.2).max(8),
  rotation: unit.min(-360).max(360),
};

export const TextLayerSchema = z.object({
  ...base,
  type: z.literal("text"),
  text: z.string().min(1).max(MAX_TEXT_CHARS),
  font: z.enum(STORY_FONT_KEYS as [StoryFont, ...StoryFont[]]),
  color: z.enum(STORY_COLORS),
  align: z.enum(TEXT_ALIGNS),
  backing: z.enum(TEXT_BACKINGS),
});

export const EmojiLayerSchema = z.object({
  ...base,
  type: z.literal("emoji"),
  // One emoji, possibly a sequence of code points (skin tones, joined families, flags).
  emoji: z
    .string()
    .min(1)
    .max(16)
    .regex(/^[\p{Extended_Pictographic}\p{Emoji_Component}\p{Join_Control}\p{Variation_Selector}]+$/u)
    // Digits and "#" are emoji components too; a sticker needs an actual picture.
    .refine((value) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(value)),
});

export const ClockLayerSchema = z.object({
  ...base,
  type: z.literal("clock"),
  style: z.enum(["time", "date"]),
  /** When the story was made, in Unix seconds. */
  ts: z.number().int().min(0).max(4_102_444_800),
});

export const DonateLayerSchema = z.object({
  ...base,
  type: z.literal("donate"),
  post: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/),
});

export const MentionLayerSchema = z.object({
  ...base,
  type: z.literal("mention"),
  username: z.string().regex(/^[a-z0-9_]{3,20}$/),
});

export const LinkLayerSchema = z.object({
  ...base,
  type: z.literal("link"),
  url: z.string().max(MAX_URL_CHARS).refine(isWebUrl, "only http(s) links"),
});

export const SupportersLayerSchema = z.object({
  ...base,
  type: z.literal("supporters"),
});

export const LayerSchema = z.discriminatedUnion("type", [
  TextLayerSchema,
  EmojiLayerSchema,
  ClockLayerSchema,
  DonateLayerSchema,
  MentionLayerSchema,
  LinkLayerSchema,
  SupportersLayerSchema,
]);

export const OverlaySchema = z.object({
  v: z.literal(OVERLAY_VERSION),
  /** How a video is framed: its zoom over cover-fit and its offset, in frame fractions. */
  frame: z
    .object({
      scale: unit.min(1).max(5),
      x: unit.min(-2).max(2),
      y: unit.min(-2).max(2),
    })
    .optional(),
  layers: z.array(LayerSchema).max(MAX_LAYERS),
});

export type TextLayer = z.infer<typeof TextLayerSchema>;
export type EmojiLayer = z.infer<typeof EmojiLayerSchema>;
export type ClockLayer = z.infer<typeof ClockLayerSchema>;
export type DonateLayer = z.infer<typeof DonateLayerSchema>;
export type MentionLayer = z.infer<typeof MentionLayerSchema>;
export type LinkLayer = z.infer<typeof LinkLayerSchema>;
export type SupportersLayer = z.infer<typeof SupportersLayerSchema>;
export type StoryLayer = z.infer<typeof LayerSchema>;
export type StoryOverlay = z.infer<typeof OverlaySchema>;
export type MediaFrame = NonNullable<StoryOverlay["frame"]>;

/** Layers that do something when a viewer taps them. They are never drawn into a picture. */
export const INTERACTIVE_TYPES = ["donate", "mention", "link", "supporters"] as const;

export function isInteractive(layer: StoryLayer): boolean {
  return (INTERACTIVE_TYPES as readonly string[]).includes(layer.type);
}

export function isWebUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && Boolean(url.hostname);
  } catch {
    return false;
  }
}

/** "example.com" from a link, for the sticker. */
export function linkHost(value: string): string {
  try {
    return new URL(value).hostname.replace(/^www\./, "");
  } catch {
    return value;
  }
}

/** Black or white, whichever reads better on a colour (text on a solid backing). */
export function contrastOn(color: string): "#000000" | "#ffffff" {
  const hex = color.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255);
  const linear = (channel: number) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  const luminance = 0.2126 * linear(r!) + 0.7152 * linear(g!) + 0.0722 * linear(b!);
  return luminance > 0.45 ? "#000000" : "#ffffff";
}

/** CSS for a gradient background, the same picture the canvas paints when it bakes. */
export function gradientCss(key: StoryGradient): string {
  const { stops, angle } = STORY_GRADIENTS[key];
  return `linear-gradient(${angle}deg, ${stops[0]}, ${stops[1]})`;
}
