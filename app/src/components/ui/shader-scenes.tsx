"use client";

import type { CSSProperties } from "react";
import { Shader, Strands } from "shaders/react";

/**
 * The WebGPU half of `ShaderArt`, in a chunk of its own: only browsers that can run it ever
 * download it. One scene for the whole app: soft ribbons of the brand gradient drifting over
 * black, in the spirit of the artwork behind solana.com's hero. What changes between places is
 * where the ribbons run and how lively they are, never the palette.
 */

export type ArtVariant = "hero" | "wheel";
/** How lively the ribbons are: at rest, while the wheel spins, and once it has a winner. */
export type ArtMood = "calm" | "spinning" | "won";

export type SceneProps = {
  variant: ArtVariant;
  mood: ArtMood;
  onReady: () => void;
  onUnavailable: () => void;
  className?: string;
  style?: CSSProperties;
};

const BRAND = [
  { color: "#9945FF", position: 0 },
  { color: "#14F195", position: 1 },
];

/** Once the wheel has a winner the light turns to green, the colour of a settled result. */
const SETTLED = [
  { color: "#14F195", position: 0 },
  { color: "#9945FF", position: 1 },
];

const PLACEMENT: Record<ArtVariant, { start: { x: number; y: number }; end: { x: number; y: number } }> = {
  // Rising from the bottom edge to the upper right corner, on the far side of the copy.
  hero: { start: { x: 0.42, y: 1.18 }, end: { x: 1.18, y: 0 } },
  // A shallow band across the middle, behind the wheel.
  wheel: { start: { x: -0.05, y: 0.75 }, end: { x: 1.05, y: 0.3 } },
};

const MOOD: Record<ArtMood, { speed: number; amplitude: number; colorSpeed: number }> = {
  calm: { speed: 0.22, amplitude: 1.3, colorSpeed: 0.18 },
  spinning: { speed: 1.4, amplitude: 2.1, colorSpeed: 0.9 },
  won: { speed: 0.35, amplitude: 1.6, colorSpeed: 0.3 },
};

export function ShaderScene({ variant, mood, onReady, onUnavailable, className, style }: SceneProps) {
  const place = PLACEMENT[variant];
  const motion = MOOD[mood];
  return (
    <Shader
      // Nothing about the visitor or the page leaves the browser.
      disableTelemetry
      className={className}
      style={style}
      onReady={onReady}
      onUnavailable={onUnavailable}
    >
      <Strands
        stops={mood === "won" ? SETTLED : BRAND}
        colorSpace="oklab"
        lineCount={variant === "hero" ? 12 : 9}
        lineWidth={0.004}
        softness={0.4}
        spread={variant === "hero" ? 0.24 : 0.2}
        frequency={0.45}
        amplitude={motion.amplitude}
        speed={motion.speed}
        colorSpeed={motion.colorSpeed}
        colorVariance={0.85}
        start={place.start}
        end={place.end}
      />
    </Shader>
  );
}
