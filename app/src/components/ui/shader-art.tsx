"use client";

import { clsx } from "clsx";
import dynamic from "next/dynamic";
import { type CSSProperties, useState, useSyncExternalStore } from "react";

import { useReduceMotion } from "@/lib/client/prefs";

import type { ArtMood, ArtVariant } from "./shader-scenes";

const Scene = dynamic(() => import("./shader-scenes").then((module) => module.ShaderScene), {
  ssr: false,
  loading: () => null,
});

/**
 * The still version of the artwork: the same two lights as radial glows. It is what the server
 * renders, what stays without WebGPU or with reduced motion, and what the shader fades in over.
 */
const FALLBACK: Record<ArtVariant, string> = {
  hero: [
    "radial-gradient(55% 75% at 92% 12%, rgb(20 241 149 / 0.2) 0%, transparent 62%)",
    "radial-gradient(70% 95% at 70% 88%, rgb(153 69 255 / 0.42) 0%, transparent 64%)",
    "radial-gradient(40% 60% at 30% 110%, rgb(220 31 255 / 0.18) 0%, transparent 60%)",
  ].join(", "),
  wheel: [
    "radial-gradient(45% 60% at 22% 55%, rgb(153 69 255 / 0.3) 0%, transparent 65%)",
    "radial-gradient(45% 60% at 80% 40%, rgb(20 241 149 / 0.14) 0%, transparent 65%)",
  ].join(", "),
};

/** The answer cannot change while the page is open: nothing to subscribe to. */
const subscribeNever = () => () => undefined;

/**
 * No WebGPU, the visitor asked the browser to save data, or a low-memory device (a budget
 * phone, where the GPU time is better spent on scrolling): the still glow is enough.
 */
function readCapable(): boolean {
  const nav = navigator as Navigator & {
    gpu?: unknown;
    connection?: { saveData?: boolean };
    deviceMemory?: number;
  };
  const lowMemory = typeof nav.deviceMemory === "number" && nav.deviceMemory < 4;
  return Boolean(nav.gpu) && !nav.connection?.saveData && !lowMemory;
}

/**
 * Whether this browser should draw the shader at all. The server (and hydration) says no, so
 * both render the still fallback; the browser's answer follows right after.
 */
function useShaderAllowed(): boolean {
  const reduceMotion = useReduceMotion();
  const capable = useSyncExternalStore(subscribeNever, readCapable, () => false);
  return capable && !reduceMotion;
}

/**
 * Generated artwork behind a hero or the wheel: soft ribbons of the brand gradient on black,
 * drawn on the GPU by the open-source `shaders` library (WebGPU).
 *
 * - The still CSS glow is always painted first; the shader fades in over it once its first
 *   frame is ready. A browser that turns out unable to run it keeps the glow, silently.
 * - The WebGPU chunk is only fetched where it can run: never on the server, never without
 *   `navigator.gpu`, with reduced motion (system or Settings), or when saving data.
 * - The canvas renders at half the CSS size and is scaled up. The art is soft, so the frame
 *   looks the same and costs a quarter of the pixels, which is what keeps phones smooth. The
 *   library pauses it by itself while it is off screen.
 */
export function ShaderArt({
  variant,
  mood = "calm",
  className,
  style,
}: {
  variant: ArtVariant;
  mood?: ArtMood;
  className?: string;
  style?: CSSProperties;
}) {
  const allowed = useShaderAllowed();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const live = allowed && !failed;
  return (
    <div
      aria-hidden
      className={clsx("pointer-events-none absolute inset-0 overflow-hidden", className)}
      style={style}
    >
      <div
        className={clsx(
          "absolute inset-0 transition-opacity duration-700 ease-[var(--ease-quiet)]",
          live && ready ? "opacity-0" : "opacity-100",
        )}
        style={{ background: FALLBACK[variant] }}
      />
      {live ? (
        <div
          className={clsx(
            "absolute top-0 left-0 h-1/2 w-1/2 origin-top-left scale-200 transition-opacity duration-700 ease-[var(--ease-quiet)]",
            // A touch under full strength: the ribbons are light behind content, never a glare.
            ready ? "opacity-85" : "opacity-0",
          )}
        >
          <Scene
            variant={variant}
            mood={mood}
            className="size-full"
            onReady={() => setReady(true)}
            onUnavailable={() => setFailed(true)}
          />
        </div>
      ) : null}
    </div>
  );
}
