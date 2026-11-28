"use client";

import { useEffect, useState } from "react";
import { Aurora, FilmGrain, getWebGPUSupport, Shader, SunBurst, Vignette } from "shaders/react";

/**
 * The GPU half of `ShaderBackdrop`, in its own chunk: the shader engine is only downloaded by
 * browsers that will run it. Every scene is built from generators plus per-pixel filters (no
 * blur or glass passes), which the engine prices at well under a millisecond a frame.
 */

export type SceneName = "aurora" | "burst";

export default function ShaderScene({
  scene,
  onReady,
  onUnavailable,
}: {
  scene: SceneName;
  onReady: () => void;
  onUnavailable: () => void;
}) {
  // `navigator.gpu` can exist on a blocklisted driver; asking for an adapter tells for sure.
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    let alive = true;
    getWebGPUSupport().then(
      (result) => {
        if (!alive) return;
        if (result.supported) setSupported(true);
        else onUnavailable();
      },
      () => alive && onUnavailable(),
    );
    return () => {
      alive = false;
    };
  }, [onUnavailable]);

  if (!supported) return null;
  return (
    <Shader className="size-full" disableTelemetry onReady={onReady} onUnavailable={onUnavailable}>
      {scene === "aurora" ? (
        <>
          {/* Curtains of the brand colours, rising from the top right and slow. */}
          {/* Mixed in linear light: a hue-based space would swing between purple and green
              through red and orange, which are not brand colours. */}
          <Aurora
            colorA="#9945ff"
            colorB="#14f195"
            colorC="#7c3aed"
            colorSpace="linear"
            intensity={62}
            speed={2.2}
            waviness={58}
            rayDensity={26}
            height={118}
            curtainCount={3}
            balance={46}
            center={{ x: 0.72, y: 0 }}
          />
          <Vignette color="#000000" center={{ x: 0.7, y: 0.25 }} radius={0.72} falloff={0.7} intensity={1} />
          <FilmGrain strength={0.12} />
        </>
      ) : (
        <>
          {/* The winner's light: slow rays of the brand green from behind the wheel, on a
              violet dusk. The element's own mask fades it out at the edges. */}
          <SunBurst
            color="#14f195"
            background="#12072a"
            center={{ x: 0.5, y: 0.5 }}
            rayCount={20}
            softness={0.5}
            radius={1.1}
            feather={1.6}
            speed={0.12}
          />
          <FilmGrain strength={0.1} />
        </>
      )}
    </Shader>
  );
}
