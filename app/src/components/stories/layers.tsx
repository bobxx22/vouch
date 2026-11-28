"use client";

import { clsx } from "clsx";
import { HandCoins, Link2, Lock } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useMemo } from "react";

import {
  clockBlock,
  clockText,
  displayText,
  EMOJI_SIZE,
  layoutText,
  lineOffsets,
  STORY_WIDTH,
  type TextBlock,
  textColors,
} from "@/lib/client/story-canvas";
import { MASK, maskIfStreamer, useStreamer } from "@/lib/client/streamer";
import { STORY_FONTS, type StoryFont, type StoryLayer, linkHost } from "@/lib/shared/story-overlay";

/**
 * Story layers as page elements, inside a frame that is a size container: every length is in
 * `cqw` (hundredths of the frame's width), so a layer has the same size relative to the story
 * on a phone, on a desktop and in the 1080-pixel picture it may be baked into.
 */

/** Places a layer at its centre, turned and scaled around that centre. */
export function layerStyle(layer: Pick<StoryLayer, "x" | "y" | "rotation" | "scale">): CSSProperties {
  return {
    position: "absolute",
    left: `${layer.x * 100}%`,
    top: `${layer.y * 100}%`,
    transform: `translate(-50%, -50%) rotate(${layer.rotation}deg) scale(${layer.scale})`,
  };
}

const cqw = (px: number) => `${(px / STORY_WIDTH) * 100}cqw`;

const FAMILY: Record<StoryFont, string> = {
  sans: "var(--font-sans)",
  light: "var(--font-sans)",
  heavy: "var(--font-sans)",
  mono: "var(--font-mono)",
};

/** Lines exactly as the canvas laid them out, each with its own backing. */
function Block({
  block,
  font,
  align,
  colors,
}: {
  block: TextBlock;
  font: StoryFont;
  align: "center" | "left" | "right";
  colors: { text: string; backing: string | null };
}) {
  const offsets = lineOffsets(block, align);
  return (
    <span
      className="relative block"
      style={{ width: cqw(block.width), height: cqw(block.height) }}
    >
      {block.lines.map((line, index) => (
        <span
          key={index}
          className="absolute block whitespace-pre"
          style={{
            left: cqw(offsets[index]! - block.padX),
            top: cqw(index * block.lineHeight),
            width: cqw(line.width + block.padX * 2),
            height: cqw(block.lineHeight),
            lineHeight: cqw(block.lineHeight),
            paddingLeft: cqw(block.padX),
            fontFamily: FAMILY[font],
            fontWeight: STORY_FONTS[font].weight,
            fontSize: cqw(block.px),
            letterSpacing: 0,
            color: colors.text,
            background: colors.backing && line.text.trim() ? colors.backing : undefined,
            borderRadius: cqw(block.px * 0.22),
          }}
        >
          {line.text}
        </span>
      ))}
    </span>
  );
}

export type LayerContext = {
  /** For the clock: the language's date and time format. */
  locale: string;
  /** For the supporters badge: the story's threshold, already formatted ("$5"), if any. */
  threshold: string | null;
  /** For the support sticker: the title of the post it points to, when known. */
  postTitle: (address: string) => string | undefined;
  labels: { support: string; supportersOnly: string; supporters: (amount: string) => string };
  /** Bumped when the type faces finish loading, so text is measured again. */
  fontsVersion?: number;
};

function TextVisual({ layer, fontsVersion }: { layer: Extract<StoryLayer, { type: "text" }>; fontsVersion?: number }) {
  // Streamer mode: an address, @handle or amount in the words is replaced before layout.
  const streamer = useStreamer();
  const text = streamer ? maskIfStreamer(displayText(layer)) : displayText(layer);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- measured again once fonts load
  const block = useMemo(() => layoutText(text, layer.font), [text, layer.font, fontsVersion]);
  return <Block block={block} font={layer.font} align={layer.align} colors={textColors(layer)} />;
}

function ClockVisual({
  layer,
  locale,
  fontsVersion,
}: {
  layer: Extract<StoryLayer, { type: "clock" }>;
  locale: string;
  fontsVersion?: number;
}) {
  const text = clockText(layer.style, layer.ts, locale);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- measured again once fonts load
  const block = useMemo(() => clockBlock(layer.style, text), [layer.style, text, fontsVersion]);
  return (
    <Block
      block={block}
      font={layer.style === "time" ? "sans" : "mono"}
      align="center"
      colors={{ text: "#ffffff", backing: "rgb(0 0 0 / 0.45)" }}
    />
  );
}

/** A sticker's pill: the same rounded white surface for every kind that reacts to a tap. */
function Pill({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={clsx(
        "flex items-center gap-[1.6cqw] rounded-full px-[3.6cqw] py-[1.9cqw] text-[4.6cqw] leading-none font-medium whitespace-nowrap shadow-[0_1.2cqw_4cqw_rgb(0_0_0/0.35)]",
        className ?? "bg-white text-black",
      )}
    >
      {children}
    </span>
  );
}

/** What a layer looks like, without its position. */
export function LayerVisual({ layer, context }: { layer: StoryLayer; context: LayerContext }) {
  const streamer = useStreamer();
  switch (layer.type) {
    case "text":
      return <TextVisual layer={layer} fontsVersion={context.fontsVersion} />;
    case "clock":
      return <ClockVisual layer={layer} locale={context.locale} fontsVersion={context.fontsVersion} />;
    case "emoji":
      return (
        <span className="block leading-none" style={{ fontSize: `${EMOJI_SIZE * 100}cqw` }}>
          {layer.emoji}
        </span>
      );
    case "donate": {
      const title = context.postTitle(layer.post);
      return (
        <span className="flex w-[58cqw] flex-col gap-[1.4cqw] rounded-[3cqw] bg-white px-[3.6cqw] py-[3cqw] text-black shadow-[0_1.2cqw_4cqw_rgb(0_0_0/0.35)]">
          <span className="flex items-center gap-[1.4cqw] font-mono text-[2.8cqw] leading-none font-medium tracking-[0.1em] uppercase">
            <HandCoins className="size-[3.6cqw]" aria-hidden />
            {context.labels.support}
          </span>
          <span className="line-clamp-2 text-[4.6cqw] leading-[1.15] font-medium tracking-[-0.02em] wrap-anywhere">
            {title ? maskIfStreamer(title) : "…"}
          </span>
        </span>
      );
    }
    case "mention":
      return <Pill>@{streamer ? MASK : layer.username}</Pill>;
    case "link":
      return (
        <Pill>
          <Link2 className="size-[4.4cqw] shrink-0" aria-hidden />
          <span className="max-w-[52cqw] truncate">{linkHost(layer.url)}</span>
        </Pill>
      );
    case "supporters":
      return (
        <Pill className="bg-[linear-gradient(135deg,var(--color-purple),var(--color-green))] text-black">
          <Lock className="size-[4cqw] shrink-0" aria-hidden />
          {context.threshold ? context.labels.supporters(context.threshold) : context.labels.supportersOnly}
        </Pill>
      );
  }
}

/**
 * A 9:16 frame fitted inside its parent (letterboxed, never cropped), the box every layer is
 * positioned in. The parent must be a size container; the frame is one too, for `cqw`.
 */
export const FRAME_CLASS = "absolute inset-0 m-auto overflow-hidden [container-type:size]";
export const FRAME_STYLE: CSSProperties = {
  width: "min(100cqw, 56.25cqh)",
  height: "min(100cqh, 177.7778cqw)",
};
