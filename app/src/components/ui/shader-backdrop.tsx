"use client";

import { clsx } from "clsx";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { useReduceMotion } from "@/lib/client/prefs";

import type { SceneName } from "./shader-scene";

/** The engine and the scenes load on demand, after the page is interactive. */
const ShaderScene = dynamic(() => import("./shader-scene"), { ssr: false });

const noSubscription = () => () => {};

function isCapable(): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return "gpu" in navigator && !connection?.saveData;
}

/**
 * What every scene looks like without a GPU: the same light, drawn once by CSS. It is also
 * what shows while the shader compiles, so the moment the canvas fades in changes nothing
 * but the motion.
 */
const FALLBACK: Record<SceneName, string> = {
  aurora: [
    "radial-gradient(60% 85% at 82% 0%, rgb(20 241 149 / 0.30) 0%, transparent 62%)",
    "radial-gradient(55% 80% at 62% 8%, rgb(153 69 255 / 0.55) 0%, transparent 64%)",
    "radial-gradient(40% 60% at 96% 30%, rgb(220 31 255 / 0.28) 0%, transparent 70%)",
  ].join(", "),
  burst: [
    "radial-gradient(closest-side, rgb(20 241 149 / 0.30) 0%, rgb(153 69 255 / 0.16) 55%, transparent 100%)",
  ].join(", "),
};

type Props = {
  scene: SceneName;
  className?: string;
  /**
   * Fraction of the element's size the shader draws at; the canvas is scaled up to fill it.
   * The scenes are soft light, where a half-resolution canvas looks the same and costs a
   * quarter of the pixels, which is what keeps phones at full frame rate.
   */
  resolution?: number;
};

/**
 * A live WebGPU light behind a section, in the brand colours.
 *
 * Shown only when it can run well: never with reduced motion (the system setting or the one
 * in Settings), never with Save-Data, never without WebGPU (or when the GPU gives up later),
 * and not before the element comes near the screen. In each of those cases the CSS version
 * of the same light stays, so the section looks finished either way. The engine pauses the
 * canvas by itself while it is off screen. Purely decorative: hidden from assistive technology.
 */
export function ShaderBackdrop({ scene, className, resolution = 0.5 }: Props) {
  const reduceMotion = useReduceMotion();
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  // A cheap first answer, false on the server; the scene asks the GPU for an adapter before
  // drawing anything.
  const capable = useSyncExternalStore(noSubscription, isCapable, () => false);

  useEffect(() => {
    const element = box.current;
    if (!element || near) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: "200px 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [near]);

  const onReady = useCallback(() => setReady(true), []);
  const onUnavailable = useCallback(() => {
    setFailed(true);
    setReady(false);
  }, []);

  const live = capable && near && !failed && !reduceMotion;
  const shown = live && ready;
  const scale = Math.min(1, Math.max(0.25, resolution));

  return (
    <div ref={box} className={clsx("pointer-events-none absolute inset-0 overflow-hidden", className)} aria-hidden>
      <div
        className="absolute inset-0 transition-opacity duration-700 ease-out"
        style={{ background: FALLBACK[scene], opacity: shown ? 0 : 1 }}
      />
      {live ? (
        <div
          className="absolute top-0 left-0 origin-top-left transition-opacity duration-700 ease-out"
          style={{
            width: `${scale * 100}%`,
            height: `${scale * 100}%`,
            transform: `scale(${1 / scale})`,
            opacity: shown ? 1 : 0,
          }}
        >
          <ShaderScene scene={scene} onReady={onReady} onUnavailable={onUnavailable} />
        </div>
      ) : null}
    </div>
  );
}
