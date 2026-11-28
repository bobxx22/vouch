"use client";

import { GripVertical } from "lucide-react";
import { useRef, type PointerEvent, type ReactNode } from "react";

import { getPrefs, setPref, useReduceMotion } from "@/lib/client/prefs";
import { useT } from "@/lib/client/i18n";
import { PREF_CHOICES, type Prefs } from "@/lib/shared/prefs";

type Corner = Prefs["dock"];

/** How far the pointer has to travel before a press becomes a drag (a click stays a click). */
const DRAG_THRESHOLD_PX = 6;

/**
 * The wallet, notifications and streamer indicator floating in a corner of the window on wide
 * screens, in place of a top bar. Drag it anywhere and it settles in the nearest corner; the
 * grip also moves it to the next corner from the keyboard. The corner is a preference mirrored
 * on <html>, so CSS (`.wallet-dock`) puts it in the right place before the app has loaded.
 */
export function WalletDock({ children }: { children: ReactNode }) {
  const t = useT();
  const reducedMotion = useReduceMotion();
  const ref = useRef<HTMLDivElement>(null);
  const justDragged = useRef(false);

  /** Moves the dock to `corner`, sliding it from where it is now (FLIP). */
  function settle(corner: Corner, from: DOMRect) {
    const el = ref.current;
    if (!el) return;
    setPref("dock", corner);
    el.style.transform = "";
    const to = el.getBoundingClientRect();
    if (reducedMotion) return;
    el.animate(
      [{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: "none" }],
      { duration: 240, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
    );
  }

  /**
   * Follows the pointer on the window, not on the dock: a quick flick leaves the dock before
   * the first move arrives. No pointer capture either, so a press that never travels stays an
   * ordinary click on the button under it.
   */
  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || event.pointerType === "touch") return;
    const el = ref.current;
    if (!el) return;
    const startX = event.clientX;
    const startY = event.clientY;
    const id = event.pointerId;
    let moved = false;

    const onMove = (move: globalThis.PointerEvent) => {
      if (move.pointerId !== id) return;
      const dx = move.clientX - startX;
      const dy = move.clientY - startY;
      if (!moved) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        moved = true;
        el.dataset.dragging = "";
      }
      move.preventDefault();
      el.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    const onEnd = (end: globalThis.PointerEvent) => {
      if (end.pointerId !== id) return;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
      if (!moved) return;
      delete el.dataset.dragging;
      justDragged.current = true;
      // The click that ends a drag is not a click; forget the flag if no click follows.
      setTimeout(() => (justDragged.current = false), 0);
      const from = el.getBoundingClientRect();
      if (end.type === "pointercancel") {
        settle(getPrefs().dock, from);
        return;
      }
      const x = from.left + from.width / 2;
      const y = from.top + from.height / 2;
      const corner = `${y < window.innerHeight / 2 ? "top" : "bottom"}-${
        x < window.innerWidth / 2 ? "left" : "right"
      }` as Corner;
      settle(corner, from);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
  }

  function nextCorner() {
    const el = ref.current;
    if (!el) return;
    const order = PREF_CHOICES.dock;
    const current = order.indexOf(getPrefs().dock);
    settle(order[(current + 1) % order.length], el.getBoundingClientRect());
  }

  return (
    <div
      ref={ref}
      role="group"
      aria-label={t.shell.dockAria}
      onPointerDown={onPointerDown}
      // Links inside (the bell) are natively draggable, which would cancel the gesture.
      onDragStart={(event) => event.preventDefault()}
      onClickCapture={(event) => {
        if (!justDragged.current) return;
        justDragged.current = false;
        event.preventDefault();
        event.stopPropagation();
      }}
      className="wallet-dock chrome hidden cursor-grab touch-none items-center gap-1.5 rounded-full border border-line py-1 pr-1 pl-0.5 shadow-[0_8px_32px_rgb(0_0_0/0.45)] select-none data-[dragging]:cursor-grabbing lg:flex"
    >
      <button
        type="button"
        onClick={nextCorner}
        title={t.shell.dockMove}
        aria-label={t.shell.dockMove}
        className="flex h-9 w-5 cursor-grab items-center justify-center rounded-full text-faint hover:text-muted focus-visible:text-ink"
      >
        <GripVertical className="size-3.5" aria-hidden />
      </button>
      {children}
    </div>
  );
}
