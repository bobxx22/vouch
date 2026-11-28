import {
  contrastOn,
  type MediaFrame,
  STORY_FONTS,
  STORY_GRADIENTS,
  type StoryFont,
  type StoryGradient,
  type StoryLayer,
  type TextLayer,
} from "@/lib/shared/story-overlay";

/**
 * Geometry and drawing of story layers, shared by the editor (which shows them as page
 * elements), the player (which shows the layers of a video) and the baking step (which draws
 * a photo story into one picture on a canvas).
 *
 * Text is laid out once, with the canvas's own measurements, at a reference width; the page
 * then places exactly those lines instead of letting CSS wrap them. That is what keeps the
 * text in a baked picture where the creator saw it in the editor.
 */

/** Size of a baked story picture: 9:16, the usual resolution of a phone story. */
export const STORY_WIDTH = 1080;
export const STORY_HEIGHT = 1920;
/** Text wraps at this share of the frame's width (before the layer's own scale). */
const TEXT_MAX_WIDTH = 0.84;
const LINE_HEIGHT = 1.2;
/** Space around a line's backing, in em. */
const BACKING_X = 0.3;
const BACKING_RADIUS = 0.22;
/** Emoji are drawn larger than text: a sticker, not a word. */
export const EMOJI_SIZE = 0.17;
const CLOCK_SIZE = { time: 0.13, date: 0.075 } as const;

// ---------------------------------------------------------------------------
// Fonts
// ---------------------------------------------------------------------------

/** The font families the page uses (with their fallbacks), read from the CSS variables. */
function families(): { sans: string; mono: string } {
  const style = getComputedStyle(document.documentElement);
  return {
    sans: style.getPropertyValue("--font-geist").trim() || "system-ui, sans-serif",
    mono: style.getPropertyValue("--font-geist-mono").trim() || "ui-monospace, monospace",
  };
}

export function canvasFont(font: StoryFont, px: number): string {
  const spec = STORY_FONTS[font];
  const family = families()[spec.family];
  return `${spec.weight} ${px}px ${family}`;
}

/** Waits until the type faces of every style are loaded, so measurements are final. */
export async function loadStoryFonts(): Promise<void> {
  await Promise.all(
    (Object.keys(STORY_FONTS) as StoryFont[]).map((font) =>
      document.fonts.load(canvasFont(font, 40), "Aa Яя 09").catch(() => undefined),
    ),
  );
}

let measureContext: CanvasRenderingContext2D | null = null;
function measurer(): CanvasRenderingContext2D {
  measureContext ??= document.createElement("canvas").getContext("2d");
  if (!measureContext) throw new Error("Canvas is not available");
  return measureContext;
}

// ---------------------------------------------------------------------------
// Text layout
// ---------------------------------------------------------------------------

export type TextBlock = {
  lines: { text: string; width: number }[];
  /** Font size in pixels at the reference width. */
  px: number;
  lineHeight: number;
  /** Width and height of the whole block, backing included, at the reference width. */
  width: number;
  height: number;
  /** Where the baseline sits inside a line box, as CSS places it. */
  baseline: number;
  padX: number;
};

export function displayText(layer: Pick<TextLayer, "text" | "font">): string {
  return STORY_FONTS[layer.font].upper ? layer.text.toLocaleUpperCase() : layer.text;
}

/**
 * Splits text into lines that fit the frame, word by word (a word longer than a line is
 * broken by character), keeping the line breaks the person typed.
 */
export function layoutText(text: string, font: StoryFont, size: number = STORY_FONTS[font].size): TextBlock {
  const context = measurer();
  const px = size * STORY_WIDTH;
  context.font = canvasFont(font, px);
  const max = TEXT_MAX_WIDTH * STORY_WIDTH;
  const measure = (value: string) => context.measureText(value).width;

  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    for (const token of paragraph.split(/(\s+)/).filter((part) => part.length > 0)) {
      // Spaces only matter between words.
      if (/^\s+$/.test(token)) {
        if (line) line += token;
        continue;
      }
      if (measure((line + token).trimEnd()) <= max) {
        line += token;
        continue;
      }
      if (line.trim()) lines.push(line.trimEnd());
      line = "";
      if (measure(token) <= max) {
        line = token;
        continue;
      }
      // A single word wider than the line is broken by character.
      for (const char of Array.from(token)) {
        if (line && measure(line + char) > max) {
          lines.push(line);
          line = "";
        }
        line += char;
      }
    }
    lines.push(line.trimEnd());
  }

  const metrics = context.measureText("Hg");
  const ascent = metrics.fontBoundingBoxAscent ?? px * 0.92;
  const descent = metrics.fontBoundingBoxDescent ?? px * 0.24;
  const lineHeight = px * LINE_HEIGHT;
  const padX = px * BACKING_X;
  const measured = lines.map((value) => ({ text: value, width: measure(value) }));
  const widest = Math.max(0, ...measured.map((line) => line.width));
  return {
    lines: measured,
    px,
    lineHeight,
    width: widest + padX * 2,
    height: lineHeight * measured.length,
    // CSS centres the font's ascent + descent inside the line box.
    baseline: (lineHeight - (ascent + descent)) / 2 + ascent,
    padX,
  };
}

/** Where each line starts inside the block, for an alignment. */
export function lineOffsets(block: TextBlock, align: TextLayer["align"]): number[] {
  return block.lines.map((line) => {
    if (align === "left") return block.padX;
    if (align === "right") return block.width - block.padX - line.width;
    return (block.width - line.width) / 2;
  });
}

/** The colours of a text layer: the text itself and the backing behind each line. */
export function textColors(layer: Pick<TextLayer, "color" | "backing">): {
  text: string;
  backing: string | null;
} {
  if (layer.backing === "solid") return { text: contrastOn(layer.color), backing: layer.color };
  if (layer.backing === "soft") {
    return {
      text: layer.color,
      backing: layer.color === "#000000" ? "rgb(255 255 255 / 0.72)" : "rgb(0 0 0 / 0.55)",
    };
  }
  return { text: layer.color, backing: null };
}

export function clockText(style: "time" | "date", ts: number, locale: string): string {
  const date = new Date(ts * 1000);
  return style === "time"
    ? date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString(locale, { day: "numeric", month: "short" }).toLocaleUpperCase();
}

/** The clock is drawn as a text block with a soft backing. */
export function clockBlock(style: "time" | "date", text: string): TextBlock {
  return layoutText(text, style === "time" ? "sans" : "mono", CLOCK_SIZE[style]);
}

// ---------------------------------------------------------------------------
// Media framing
// ---------------------------------------------------------------------------

/**
 * Size of a picture or video that covers the 9:16 frame at zoom 1, in frame fractions
 * (1 = the frame's width, or height).
 */
export function coverSize(mediaWidth: number, mediaHeight: number): { width: number; height: number } {
  const frameAspect = STORY_WIDTH / STORY_HEIGHT;
  const aspect = mediaWidth > 0 && mediaHeight > 0 ? mediaWidth / mediaHeight : frameAspect;
  return aspect > frameAspect
    ? { width: aspect / frameAspect, height: 1 }
    : { width: 1, height: frameAspect / aspect };
}

/** Keeps the media covering the whole frame: no zoom below 1, no edge pulled inside. */
export function clampFrame(frame: MediaFrame, mediaWidth: number, mediaHeight: number): MediaFrame {
  const scale = Math.min(5, Math.max(1, frame.scale));
  const cover = coverSize(mediaWidth, mediaHeight);
  const maxX = (cover.width * scale - 1) / 2;
  const maxY = (cover.height * scale - 1) / 2;
  return {
    scale,
    x: Math.min(maxX, Math.max(-maxX, frame.x)),
    y: Math.min(maxY, Math.max(-maxY, frame.y)),
  };
}

/** CSS for a framed picture or video inside a frame element (position: relative). */
export function framedMediaStyle(
  frame: MediaFrame,
  mediaWidth: number,
  mediaHeight: number,
): React.CSSProperties {
  const cover = coverSize(mediaWidth, mediaHeight);
  return {
    position: "absolute",
    width: `${cover.width * frame.scale * 100}%`,
    height: `${cover.height * frame.scale * 100}%`,
    left: `${(0.5 + frame.x) * 100}%`,
    top: `${(0.5 + frame.y) * 100}%`,
    transform: "translate(-50%, -50%)",
    maxWidth: "none",
  };
}

// ---------------------------------------------------------------------------
// Baking
// ---------------------------------------------------------------------------

/** The start and end of a CSS `linear-gradient(<angle>deg, …)` across a box. */
function gradientLine(angle: number, width: number, height: number) {
  const radians = (angle * Math.PI) / 180;
  const length = Math.abs(width * Math.sin(radians)) + Math.abs(height * Math.cos(radians));
  const dx = (Math.sin(radians) * length) / 2;
  const dy = (-Math.cos(radians) * length) / 2;
  return { x0: width / 2 - dx, y0: height / 2 - dy, x1: width / 2 + dx, y1: height / 2 + dy };
}

function drawBlock(
  context: CanvasRenderingContext2D,
  block: TextBlock,
  font: StoryFont,
  align: TextLayer["align"],
  colors: { text: string; backing: string | null },
) {
  context.font = canvasFont(font, block.px);
  context.textBaseline = "alphabetic";
  context.textAlign = "left";
  const offsets = lineOffsets(block, align);
  block.lines.forEach((line, index) => {
    const top = -block.height / 2 + index * block.lineHeight;
    const left = -block.width / 2 + offsets[index]!;
    if (colors.backing && line.text.trim()) {
      context.fillStyle = colors.backing;
      context.beginPath();
      context.roundRect(
        left - block.padX,
        top,
        line.width + block.padX * 2,
        block.lineHeight,
        block.px * BACKING_RADIUS,
      );
      context.fill();
    }
    context.fillStyle = colors.text;
    context.fillText(line.text, left, top + block.baseline);
  });
}

/** Draws one decorative layer (text, emoji, clock) at its place. Stickers are not drawn. */
function drawLayer(context: CanvasRenderingContext2D, layer: StoryLayer, locale: string) {
  context.save();
  context.translate(layer.x * STORY_WIDTH, layer.y * STORY_HEIGHT);
  context.rotate((layer.rotation * Math.PI) / 180);
  context.scale(layer.scale, layer.scale);
  if (layer.type === "text") {
    drawBlock(context, layoutText(displayText(layer), layer.font), layer.font, layer.align, textColors(layer));
  } else if (layer.type === "clock") {
    const text = clockText(layer.style, layer.ts, locale);
    drawBlock(context, clockBlock(layer.style, text), layer.style === "time" ? "sans" : "mono", "center", {
      text: "#ffffff",
      backing: "rgb(0 0 0 / 0.45)",
    });
  } else if (layer.type === "emoji") {
    const px = EMOJI_SIZE * STORY_WIDTH;
    context.font = `${px}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(layer.emoji, 0, px * 0.04);
  }
  context.restore();
}

export type BakeSource =
  | { kind: "gradient"; gradient: StoryGradient }
  | { kind: "image"; image: CanvasImageSource; width: number; height: number; frame: MediaFrame };

/**
 * The finished picture of a photo or gradient story: the background, framed as in the editor,
 * with every decorative layer drawn in. JPEG, 1080 × 1920.
 */
export async function bakeStory(
  source: BakeSource,
  layers: StoryLayer[],
  locale: string,
): Promise<Blob> {
  await loadStoryFonts();
  const canvas = document.createElement("canvas");
  canvas.width = STORY_WIDTH;
  canvas.height = STORY_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is not available");

  if (source.kind === "gradient") {
    const { stops, angle } = STORY_GRADIENTS[source.gradient];
    const line = gradientLine(angle, STORY_WIDTH, STORY_HEIGHT);
    const gradient = context.createLinearGradient(line.x0, line.y0, line.x1, line.y1);
    gradient.addColorStop(0, stops[0]);
    gradient.addColorStop(1, stops[1]);
    context.fillStyle = gradient;
    context.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);
  } else {
    context.fillStyle = "#000000";
    context.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);
    const cover = coverSize(source.width, source.height);
    const width = cover.width * source.frame.scale * STORY_WIDTH;
    const height = cover.height * source.frame.scale * STORY_HEIGHT;
    const left = (0.5 + source.frame.x) * STORY_WIDTH - width / 2;
    const top = (0.5 + source.frame.y) * STORY_HEIGHT - height / 2;
    context.drawImage(source.image, left, top, width, height);
  }

  for (const layer of layers) drawLayer(context, layer, locale);

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Could not encode the story"))),
      "image/jpeg",
      0.9,
    ),
  );
}
