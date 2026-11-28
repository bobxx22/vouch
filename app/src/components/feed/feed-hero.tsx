"use client";

import { clsx } from "clsx";
import { ArrowRight, X } from "lucide-react";
import { useSyncExternalStore } from "react";

import { KIND_ICON, KIND_TEXT } from "@/components/post/post-bits";
import { ShaderBackdrop } from "@/components/ui/shader-backdrop";
import { useT } from "@/lib/client/i18n";
import type { PostKindName } from "@/lib/shared/types";

/** "closed" once the visitor hid the introduction. Kept in this browser only. */
const STATE_KEY = "vouch.hero";
const listeners = new Set<() => void>();

function readClosed(): boolean {
  try {
    return window.localStorage.getItem(STATE_KEY) === "closed";
  } catch {
    return false;
  }
}

function close(): void {
  try {
    window.localStorage.setItem(STATE_KEY, "closed");
  } catch {
    // Without storage it stays hidden until the page reloads.
  }
  listeners.forEach((listener) => listener());
}

function useClosed(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    readClosed,
    // Shown until the browser says otherwise: a first visit sees the claim at once.
    () => false,
  );
}

const KINDS: PostKindName[] = ["ask", "promise", "auction"];

/**
 * The first thing on the feed for someone who has never heard of Vouch: the claim, one
 * sentence of how it works, and the three kinds of post as doors into the feed (each one
 * filters it). It is the one gradient moment of the screen: a live aurora in the brand
 * colours (CSS light without WebGPU or with reduced motion). It can be hidden for good.
 */
export function FeedHero({
  kind,
  onKind,
}: {
  kind: PostKindName | "";
  onKind: (kind: PostKindName | "") => void;
}) {
  const t = useT();
  const h = t.feed.hero;
  const closed = useClosed();
  if (closed) return null;

  return (
    <section
      aria-label={h.aria}
      // Between 1024 and 1280px the wallet floats over the top of this column: start below it.
      className="relative isolate mb-4 overflow-hidden rounded-2xl border border-line bg-bg lg:mb-5 lg:max-xl:mt-14"
    >
      <ShaderBackdrop scene="aurora" />
      {/* Keeps the words at full contrast over the brightest part of the light. */}
      <div
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgb(0_0_0/0.78)_0%,rgb(0_0_0/0.45)_48%,transparent_80%)]"
        aria-hidden
      />

      <button
        type="button"
        onClick={close}
        aria-label={h.close}
        className="pressable absolute top-2 right-2 z-10 flex size-9 items-center justify-center rounded-full text-white/70 transition-colors duration-200 hover:bg-white/10 hover:text-white sm:top-3 sm:right-3"
      >
        <X className="size-4" aria-hidden />
      </button>

      <div className="relative px-5 pt-5 pb-5 sm:px-7 sm:pt-8 sm:pb-6">
        <h1 className="display max-w-[15ch] pr-6 text-[clamp(25px,8vw,34px)] text-balance sm:max-w-none sm:pr-8 sm:text-[44px] lg:text-[48px]">
          {h.claim} <span className="font-light text-white/72">{h.claimLight}</span>
        </h1>
        <p className="mt-3 max-w-[46ch] text-[14px] leading-relaxed text-white/80 sm:text-[16px]">{h.lead}</p>
      </div>

      {/* Three doors into the feed. The chosen kind is lit in green, the colour of state. */}
      <div
        role="group"
        aria-label={h.kindsAria}
        className="relative grid grid-cols-3 border-t border-white/12 bg-black/35 backdrop-blur-md"
      >
        {KINDS.map((value, index) => {
          const Icon = KIND_ICON[value];
          const selected = kind === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={selected}
              onClick={() => onKind(selected ? "" : value)}
              className={clsx(
                "group relative flex min-w-0 flex-col items-start gap-1 px-3 py-3 text-left transition-colors duration-200 sm:px-5 sm:py-4",
                index > 0 && "border-l border-white/12",
                selected ? "bg-white/8" : "hover:bg-white/5",
              )}
            >
              {selected ? <span className="absolute inset-x-0 top-0 h-0.5 bg-green" aria-hidden /> : null}
              {/* Phones stack the icon over the name: three names side by side do not fit
                  a 320px screen with their icons in front. */}
              <span className="flex w-full items-center gap-2 max-sm:flex-col max-sm:items-start max-sm:gap-1.5">
                <Icon className={clsx("size-4 shrink-0", KIND_TEXT[value])} aria-hidden />
                <span className="max-w-full truncate text-[14px] font-medium sm:text-[15px]">{t.post.kinds[value]}</span>
                <ArrowRight
                  className="ml-auto hidden size-4 shrink-0 text-white/40 transition-[translate,color] duration-200 group-hover:translate-x-0.5 group-hover:text-white sm:block"
                  aria-hidden
                />
              </span>
              <span className="line-clamp-2 text-[12px] leading-snug text-white/60 sm:text-[13px]">
                {h.kinds[value]}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
