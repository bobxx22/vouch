"use client";

/* eslint-disable @next/next/no-img-element */
import { useQueryClient } from "@tanstack/react-query";
import { clsx } from "clsx";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Baseline,
  Camera,
  Check,
  Eye,
  Images,
  Lock,
  Sticker,
  Trash2,
  Type,
  Undo2,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";

import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { api, uploadFile } from "@/lib/client/api";
import { describeError } from "@/lib/client/errors";
import { formatUsd, handleOf, parseUsd } from "@/lib/client/format";
import { useEnsureSession, useMyProfile, useWallet } from "@/lib/client/hooks";
import { useLocale, useT } from "@/lib/client/i18n";
import { blurPreview } from "@/lib/client/media";
import { useFeed } from "@/lib/client/posts";
import { useReduceMotion } from "@/lib/client/prefs";
import {
  type BakeSource,
  bakeStory,
  clampFrame,
  framedMediaStyle,
  loadStoryFonts,
  STORY_HEIGHT,
  STORY_WIDTH,
  textColors,
} from "@/lib/client/story-canvas";
import { accessLabel } from "@/lib/client/stories";
import { LOCALE_TAGS } from "@/lib/i18n";
import {
  gradientCss,
  isInteractive,
  MAX_LAYERS,
  type MediaFrame,
  OVERLAY_VERSION,
  STORY_COLORS,
  STORY_FONT_KEYS,
  STORY_FONTS,
  STORY_GRADIENTS,
  type StoryColor,
  type StoryFont,
  type StoryGradient,
  type StoryLayer,
  type StoryOverlay,
  TEXT_ALIGNS,
  TEXT_BACKINGS,
  type TextLayer,
} from "@/lib/shared/story-overlay";
import type { StoryAccess } from "@/lib/shared/types";

import { AudienceSheet, DiscardSheet, type LayerDraft, StickerSheet } from "./editor-sheets";
import { FRAME_CLASS, FRAME_STYLE, LayerVisual, layerStyle } from "./layers";

/** Within this distance of the centre lines a layer sticks to them. */
const SNAP_PX = 8;
/** Within this angle of a right angle a turned layer sits straight. */
const SNAP_DEGREES = 4;
/** A press shorter than this, without movement, is a tap. */
const TAP_MS = 320;
const TAP_SLOP_PX = 7;
/** The pointer within this distance of the trash's centre deletes the layer on release. */
const TRASH_RADIUS = 56;
const HISTORY_LIMIT = 50;

type Background =
  | { kind: "gradient"; gradient: StoryGradient }
  | { kind: "image"; file: File; url: string; width: number; height: number }
  | { kind: "video"; file: File; url: string; width: number; height: number };

type Snapshot = { layers: StoryLayer[]; frame: MediaFrame; gradient: StoryGradient | null };

type Draft = Omit<TextLayer, "id" | "type"> & { id: string | null };

type Point = { x: number; y: number };
type Target =
  | { kind: "layer"; id: string }
  | { kind: "handle"; id: string }
  | { kind: "media" }
  | { kind: "empty" };

type Gesture = {
  target: Target;
  points: Map<number, Point>;
  /** Where the current set of fingers started, and the values they started from. */
  base: { points: Map<number, Point>; layer: StoryLayer | null; frame: MediaFrame };
  /** The values on screen right now (written to the element, not to React state). */
  live: { layer: StoryLayer | null; frame: MediaFrame };
  origin: Point;
  startedAt: number;
  moved: boolean;
  before: Snapshot;
};

const NO_FRAME: MediaFrame = { scale: 1, x: 0, y: 0 };
const GRADIENT_KEYS = Object.keys(STORY_GRADIENTS) as StoryGradient[];

function newId(): string {
  return Math.random().toString(36).slice(2, 10);
}

function normalizeAngle(degrees: number): number {
  const turned = ((degrees % 360) + 540) % 360 - 180;
  const straight = Math.round(turned / 90) * 90;
  return Math.abs(turned - straight) < SNAP_DEGREES ? straight : turned;
}

/** Keeps a finger's events coming to the canvas even when it slides off a layer. */
function capture(event: ReactPointerEvent<HTMLElement>): void {
  try {
    event.currentTarget.setPointerCapture(event.pointerId);
  } catch {
    // A pointer that is already gone cannot be captured; the gesture still works without it.
  }
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const angle = (a: Point, b: Point) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
const middle = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Writes a layer's place straight to its element while a finger moves it (no re-render). */
function writeLayer(element: HTMLElement, layer: Pick<StoryLayer, "x" | "y" | "scale" | "rotation">, overTrash: boolean) {
  element.style.left = `${layer.x * 100}%`;
  element.style.top = `${layer.y * 100}%`;
  element.style.transform = `translate(-50%, -50%) rotate(${layer.rotation}deg) scale(${layer.scale * (overTrash ? 0.5 : 1)})`;
  element.style.opacity = overTrash ? "0.55" : "";
  element.style.setProperty("--layer-scale", String(layer.scale));
}

type Props = { open: boolean; onClose: () => void };

/**
 * The story editor: a full-screen 9:16 canvas. A photo or video from the device (or the
 * camera), or the brand gradient for words alone; text typed right on the canvas; stickers;
 * every layer moved with a finger, pinched to size and turned with two, dropped on the trash
 * to delete. On a computer the corner handle and the wheel (Shift turns) do the same.
 *
 * Sharing bakes a photo story into one picture with its text and decorations drawn in, and
 * keeps only the stickers as layers; a video keeps everything as layers over the file.
 */
export function StoryEditor({ open, onClose }: Props) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>{open ? <Editor key="story-editor" onClose={onClose} /> : null}</AnimatePresence>,
    document.body,
  );
}

function Editor({ onClose }: { onClose: () => void }) {
  const t = useT();
  const e = t.editor;
  const locale = LOCALE_TAGS[useLocale()];
  const reduceMotion = useReduceMotion();
  const queryClient = useQueryClient();
  const { address: wallet } = useWallet();
  const profile = useMyProfile();
  const ensureSession = useEnsureSession();
  const ownPosts = useFeed({ creator: wallet }, Boolean(wallet)).data ?? [];

  const [background, setBackground] = useState<Background | null>(null);
  const [frame, setFrame] = useState<MediaFrame>(NO_FRAME);
  const [layers, setLayers] = useState<StoryLayer[]>([]);
  const [history, setHistory] = useState<Snapshot[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [sheet, setSheet] = useState<"stickers" | "audience" | "discard" | null>(null);
  const [access, setAccess] = useState<StoryAccess>("supporters");
  const [threshold, setThreshold] = useState("5");
  const [gatePost, setGatePost] = useState("");
  const [previewing, setPreviewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fontsVersion, setFontsVersion] = useState(0);
  const [frameWidth, setFrameWidth] = useState(0);
  // Feedback while a layer is dragged: changes only when a threshold is crossed.
  const [dragging, setDragging] = useState(false);
  const [overTrash, setOverTrash] = useState(false);
  const [guides, setGuides] = useState({ vertical: false, horizontal: false });

  const frameEl = useRef<HTMLDivElement>(null);
  const mediaEl = useRef<HTMLElement | null>(null);
  const trashEl = useRef<HTMLDivElement>(null);
  const layerEls = useRef(new Map<string, HTMLElement>());
  const gesture = useRef<Gesture | null>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);

  // The latest values for handlers that live outside React's render (pointer, wheel, keys).
  const state = useRef({ layers, frame, background, selected, draft, previewing, sheet, overTrash, guides });
  useEffect(() => {
    state.current = { layers, frame, background, selected, draft, previewing, sheet, overTrash, guides };
  });

  // -- set-up -----------------------------------------------------------------

  useEffect(() => {
    let alive = true;
    void loadStoryFonts().then(() => alive && setFontsVersion((value) => value + 1));
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      alive = false;
      document.body.style.overflow = overflow;
    };
  }, []);

  // Object URLs of picked files are released when the background changes or the editor closes.
  useEffect(() => {
    if (!background || background.kind === "gradient") return;
    return () => URL.revokeObjectURL(background.url);
  }, [background]);

  useEffect(() => {
    const element = frameEl.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setFrameWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, [background]);

  // -- history ----------------------------------------------------------------

  const snapshot = useCallback(
    (): Snapshot => ({
      layers: state.current.layers,
      frame: state.current.frame,
      gradient: state.current.background?.kind === "gradient" ? state.current.background.gradient : null,
    }),
    [],
  );
  const remember = useCallback((before: Snapshot) => {
    setHistory((list) => [...list.slice(-(HISTORY_LIMIT - 1)), before]);
  }, []);
  const undo = useCallback(() => {
    setHistory((list) => {
      const last = list.at(-1);
      if (!last) return list;
      setLayers(last.layers);
      setFrame(last.frame);
      if (last.gradient) setBackground({ kind: "gradient", gradient: last.gradient });
      setSelected(null);
      return list.slice(0, -1);
    });
  }, []);

  const removeLayer = useCallback(
    (id: string) => {
      remember(snapshot());
      setLayers((list) => list.filter((layer) => layer.id !== id));
      setSelected(null);
    },
    [remember, snapshot],
  );

  // -- background ---------------------------------------------------------------

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      if (file.type === "video/mp4" || file.type === "video/webm") {
        const size = await new Promise<{ width: number; height: number }>((resolve, reject) => {
          const probe = document.createElement("video");
          const url = URL.createObjectURL(file);
          probe.preload = "metadata";
          probe.muted = true;
          probe.onloadedmetadata = () => {
            resolve({ width: probe.videoWidth, height: probe.videoHeight });
            URL.revokeObjectURL(url);
          };
          probe.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error(t.errors.badVideo));
          };
          probe.src = url;
        });
        setBackground({ kind: "video", file, url: URL.createObjectURL(file), ...size });
      } else if (/^image\/(jpeg|png|webp|gif)$/.test(file.type)) {
        const bitmap = await createImageBitmap(file);
        const size = { width: bitmap.width, height: bitmap.height };
        bitmap.close();
        setBackground({ kind: "image", file, url: URL.createObjectURL(file), ...size });
      } else {
        throw new Error(e.formats);
      }
      setFrame(NO_FRAME);
      setHistory([]);
    } catch (error) {
      toast.error(t.composer.badFile, { description: describeError(error) });
    }
  };

  const startText = () => {
    setBackground((current) => current ?? { kind: "gradient", gradient: "solana" });
    startNewText();
  };

  const cycleGradient = () => {
    if (background?.kind !== "gradient") return;
    remember(snapshot());
    const next = GRADIENT_KEYS[(GRADIENT_KEYS.indexOf(background.gradient) + 1) % GRADIENT_KEYS.length]!;
    setBackground({ kind: "gradient", gradient: next });
  };

  // -- text ---------------------------------------------------------------------

  // The style of the last text is kept for the next one, as people tend to reuse it.
  const lastStyle = useRef<Pick<Draft, "font" | "color" | "align" | "backing">>({
    font: "sans",
    color: "#ffffff",
    align: "center",
    backing: "none",
  });

  function startNewText() {
    setSelected(null);
    setDraft({ id: null, text: "", x: 0.5, y: 0.42, scale: 1, rotation: 0, ...lastStyle.current });
  }

  const editText = (layer: TextLayer) => {
    setSelected(null);
    setDraft({ ...layer });
  };

  const finishText = () => {
    if (!draft) return;
    const text = draft.text.replace(/\s+$/, "").replace(/^\s*\n/, "");
    lastStyle.current = { font: draft.font, color: draft.color, align: draft.align, backing: draft.backing };
    if (!text.trim()) {
      if (draft.id) removeLayer(draft.id);
      setDraft(null);
      return;
    }
    remember(snapshot());
    const layer: TextLayer = { ...draft, id: draft.id ?? newId(), type: "text", text };
    setLayers((list) =>
      draft.id ? list.map((entry) => (entry.id === draft.id ? layer : entry)) : [...list, layer],
    );
    setDraft(null);
  };

  // -- stickers -----------------------------------------------------------------

  const addLayer = (layer: LayerDraft) => {
    if (layers.length >= MAX_LAYERS) {
      toast.error(e.tooMany);
      return;
    }
    remember(snapshot());
    const placed = { ...layer, id: newId(), x: 0.5, y: 0.5, scale: 1, rotation: 0 } as StoryLayer;
    setLayers((list) => [...list, placed]);
    setSelected(placed.id);
  };

  // -- gestures -----------------------------------------------------------------

  const rebase = (current: Gesture) => {
    current.base = { points: new Map(current.points), layer: current.live.layer, frame: current.live.frame };
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const now = state.current;
    if (now.draft || now.previewing || !now.background || busy) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const point = { x: event.clientX, y: event.clientY };
    const current = gesture.current;
    if (current) {
      // A second finger joins: the gesture goes on from where it is, now with two.
      if (current.points.size >= 2) return;
      current.points.set(event.pointerId, point);
      current.moved = true;
      capture(event);
      rebase(current);
      return;
    }
    const element = event.target as HTMLElement;
    if (element.closest("[data-no-gesture]")) return;
    const handle = element.closest<HTMLElement>("[data-handle]");
    const node = element.closest<HTMLElement>("[data-layer]");
    const id = handle?.dataset.handle ?? node?.dataset.layer ?? null;
    const layer = id ? (now.layers.find((entry) => entry.id === id) ?? null) : null;
    const target: Target =
      layer && handle
        ? { kind: "handle", id: layer.id }
        : layer
          ? { kind: "layer", id: layer.id }
          : now.background.kind === "gradient"
            ? { kind: "empty" }
            : { kind: "media" };
    capture(event);
    const points = new Map([[event.pointerId, point]]);
    gesture.current = {
      target,
      points,
      base: { points: new Map(points), layer, frame: now.frame },
      live: { layer, frame: now.frame },
      origin: point,
      // The event's own time, on the same clock as performance.now().
      startedAt: event.timeStamp,
      moved: false,
      before: snapshot(),
    };
    if (layer && now.selected !== layer.id) setSelected(layer.id);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (!current || !current.points.has(event.pointerId)) return;
    const point = { x: event.clientX, y: event.clientY };
    current.points.set(event.pointerId, point);
    if (!current.moved && distance(point, current.origin) < TAP_SLOP_PX) return;
    current.moved = true;

    const rect = frameEl.current!.getBoundingClientRect();
    const fingers = [...current.points.values()];
    const starts = [...current.base.points.values()];
    const now = state.current;

    if ((current.target.kind === "layer" || current.target.kind === "handle") && current.base.layer) {
      const start = current.base.layer;
      let next = { ...start };
      if (current.target.kind === "handle") {
        // The corner handle turns and sizes the layer around its centre.
        const centre = { x: rect.left + start.x * rect.width, y: rect.top + start.y * rect.height };
        const from = starts[0]!;
        const to = fingers[0]!;
        next.scale = Math.min(8, Math.max(0.2, start.scale * (distance(centre, to) / Math.max(distance(centre, from), 1))));
        next.rotation = normalizeAngle(start.rotation + angle(centre, to) - angle(centre, from));
      } else if (fingers.length >= 2 && starts.length >= 2) {
        const [a, b] = fingers as [Point, Point];
        const [a0, b0] = starts as [Point, Point];
        const mid = middle(a, b);
        const mid0 = middle(a0, b0);
        next.scale = Math.min(8, Math.max(0.2, start.scale * (distance(a, b) / Math.max(distance(a0, b0), 1))));
        next.rotation = normalizeAngle(start.rotation + angle(a, b) - angle(a0, b0));
        next.x = start.x + (mid.x - mid0.x) / rect.width;
        next.y = start.y + (mid.y - mid0.y) / rect.height;
      } else {
        next.x = start.x + (fingers[0]!.x - starts[0]!.x) / rect.width;
        next.y = start.y + (fingers[0]!.y - starts[0]!.y) / rect.height;
      }
      next.x = Math.min(1.2, Math.max(-0.2, next.x));
      next.y = Math.min(1.2, Math.max(-0.2, next.y));

      // Centre lines: a light pull within a few pixels, released by moving past them.
      const vertical = current.target.kind === "layer" && Math.abs(next.x - 0.5) * rect.width < SNAP_PX;
      const horizontal = current.target.kind === "layer" && Math.abs(next.y - 0.5) * rect.height < SNAP_PX;
      if (vertical) next.x = 0.5;
      if (horizontal) next.y = 0.5;
      if (vertical !== now.guides.vertical || horizontal !== now.guides.horizontal) {
        if ((vertical && !now.guides.vertical) || (horizontal && !now.guides.horizontal)) {
          navigator.vibrate?.(4);
        }
        setGuides({ vertical, horizontal });
      }

      let over = false;
      if (current.target.kind === "layer" && fingers.length === 1) {
        if (!dragging) setDragging(true);
        const trash = trashEl.current?.getBoundingClientRect();
        if (trash) {
          over =
            distance(fingers[0]!, { x: trash.left + trash.width / 2, y: trash.top + trash.height / 2 }) <
            TRASH_RADIUS;
        }
      }
      if (over !== now.overTrash) setOverTrash(over);

      next = { ...next };
      current.live.layer = next;
      const element = layerEls.current.get(start.id);
      if (element) writeLayer(element, next, over);
      return;
    }

    if (current.target.kind === "media" && now.background && now.background.kind !== "gradient") {
      const { width, height } = now.background;
      const start = current.base.frame;
      let next: MediaFrame;
      if (fingers.length >= 2 && starts.length >= 2) {
        const [a, b] = fingers as [Point, Point];
        const [a0, b0] = starts as [Point, Point];
        const mid = middle(a, b);
        const mid0 = middle(a0, b0);
        next = {
          scale: start.scale * (distance(a, b) / Math.max(distance(a0, b0), 1)),
          x: start.x + (mid.x - mid0.x) / rect.width,
          y: start.y + (mid.y - mid0.y) / rect.height,
        };
      } else {
        next = {
          scale: start.scale,
          x: start.x + (fingers[0]!.x - starts[0]!.x) / rect.width,
          y: start.y + (fingers[0]!.y - starts[0]!.y) / rect.height,
        };
      }
      next = clampFrame(next, width, height);
      current.live.frame = next;
      const element = mediaEl.current;
      if (element) Object.assign(element.style, framedMediaStyle(next, width, height));
    }
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (!current || !current.points.has(event.pointerId)) return;
    current.points.delete(event.pointerId);
    if (current.points.size > 0) {
      rebase(current);
      return;
    }
    gesture.current = null;
    const wasOverTrash = state.current.overTrash;
    if (dragging) setDragging(false);
    if (wasOverTrash) setOverTrash(false);
    if (state.current.guides.vertical || state.current.guides.horizontal) {
      setGuides({ vertical: false, horizontal: false });
    }

    const tapped =
      !current.moved && event.type === "pointerup" && event.timeStamp - current.startedAt < TAP_MS;
    if (tapped) {
      if (current.target.kind === "layer") {
        const layer = state.current.layers.find((entry) => entry.id === (current.target as { id: string }).id);
        if (layer?.type === "text") editText(layer);
      } else if (current.target.kind === "media" || current.target.kind === "empty") {
        // A tap on the picture types; with a layer selected, it only lets go of the layer.
        if (state.current.selected) setSelected(null);
        else startNewText();
      }
      return;
    }
    if (!current.moved) return;

    if ((current.target.kind === "layer" || current.target.kind === "handle") && current.live.layer) {
      const finished = current.live.layer;
      remember(current.before);
      if (current.target.kind === "layer" && wasOverTrash) {
        setLayers((list) => list.filter((layer) => layer.id !== finished.id));
        setSelected(null);
        return;
      }
      // The layer that was touched comes to the front, as on paper.
      setLayers((list) => [...list.filter((layer) => layer.id !== finished.id), finished]);
      return;
    }
    if (current.target.kind === "media") {
      remember(current.before);
      setFrame(current.live.frame);
    }
  };

  // The wheel sizes the layer under the pointer (Shift or Alt turns it); over the picture it
  // zooms the picture. A pause of the wheel closes one step of the history.
  useEffect(() => {
    const element = frameEl.current;
    if (!element) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let before: Snapshot | null = null;
    const onWheel = (event: WheelEvent) => {
      const now = state.current;
      if (now.draft || now.previewing || !now.background) return;
      event.preventDefault();
      const node = (event.target as HTMLElement).closest<HTMLElement>("[data-layer]");
      const id = node?.dataset.layer ?? now.selected;
      const delta = event.deltaY || event.deltaX;
      before ??= snapshot();
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (before) remember(before);
        before = null;
      }, 400);
      if (id) {
        const turn = event.shiftKey || event.altKey;
        setLayers((list) =>
          list.map((layer) =>
            layer.id !== id
              ? layer
              : turn
                ? { ...layer, rotation: normalizeAngle(layer.rotation + delta * 0.15) }
                : { ...layer, scale: Math.min(8, Math.max(0.2, layer.scale * Math.exp(-delta * 0.0015))) },
          ),
        );
        if (now.selected !== id) setSelected(id);
      } else if (now.background.kind !== "gradient") {
        const { width, height } = now.background;
        setFrame((current) =>
          clampFrame({ ...current, scale: current.scale * Math.exp(-delta * 0.0015) }, width, height),
        );
      }
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      element.removeEventListener("wheel", onWheel);
      clearTimeout(timer);
    };
  }, [background, remember, snapshot]);

  // -- keyboard -----------------------------------------------------------------

  const requestClose = useCallback(() => {
    if (state.current.background && !busy) setSheet("discard");
    else onClose();
  }, [busy, onClose]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const now = state.current;
      if (now.sheet || now.draft) return;
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((event.target as HTMLElement | null)?.tagName ?? "");
      if (typing) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        undo();
        return;
      }
      if (event.key === "Escape") {
        if (now.previewing) setPreviewing(false);
        else if (now.selected) setSelected(null);
        else requestClose();
        return;
      }
      if (!now.selected || now.previewing) return;
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        removeLayer(now.selected);
        return;
      }
      const step = event.shiftKey ? 0.05 : 0.01;
      const moves: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      };
      const move = moves[event.key];
      if (move) {
        event.preventDefault();
        setLayers((list) =>
          list.map((layer) =>
            layer.id === now.selected ? { ...layer, x: layer.x + move[0], y: layer.y + move[1] } : layer,
          ),
        );
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, removeLayer, requestClose]);

  // -- sharing ------------------------------------------------------------------

  const onChain = Boolean(profile.data?.onChain);
  const minSupport = parseUsd(threshold);
  const problem = ((): string | null => {
    if (!background) return null;
    if (access === "supporters") {
      if (!onChain) return t.composer.claimFirst;
      if (!minSupport || minSupport <= 0n) return t.composer.setAmount;
    }
    if (access === "post_donors" && !gatePost) return t.composer.pickPost;
    return null;
  })();

  const share = async () => {
    if (!background || busy) return;
    if (problem) {
      setSheet("audience");
      return;
    }
    setBusy(true);
    try {
      if (!(await ensureSession())) return;
      let kind: "image" | "video";
      let mediaKey: string;
      let preview: string | undefined;
      let overlay: StoryOverlay;
      if (background.kind === "video") {
        const [uploaded, blurred] = await Promise.all([
          uploadFile(background.file, "private"),
          blurPreview({ blob: background.file, kind: "video", width: background.width, height: background.height }),
        ]);
        kind = "video";
        mediaKey = uploaded.key;
        preview = blurred;
        overlay = { v: OVERLAY_VERSION, frame, layers };
      } else {
        const source: BakeSource =
          background.kind === "gradient"
            ? { kind: "gradient", gradient: background.gradient }
            : {
                kind: "image",
                image: await createImageBitmap(background.file),
                width: background.width,
                height: background.height,
                frame,
              };
        const blob = await bakeStory(
          source,
          layers.filter((layer) => !isInteractive(layer)),
          locale,
        );
        const [uploaded, blurred] = await Promise.all([
          uploadFile(blob, "private"),
          blurPreview({ blob, kind: "image", width: STORY_WIDTH, height: STORY_HEIGHT }),
        ]);
        kind = "image";
        mediaKey = uploaded.key;
        preview = blurred;
        overlay = { v: OVERLAY_VERSION, layers: layers.filter(isInteractive) };
      }
      // What the story says, for screen readers (gated like the story itself).
      const words = layers
        .filter((layer): layer is TextLayer => layer.type === "text")
        .map((layer) => layer.text)
        .join("\n")
        .slice(0, 280);
      await api.createStory({
        kind,
        mediaKey,
        preview,
        body: words || undefined,
        access,
        minSupport: access === "supporters" ? minSupport!.toString() : undefined,
        post: access === "post_donors" ? gatePost : undefined,
        overlay,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["story-tray"] }),
        queryClient.invalidateQueries({ queryKey: ["stories"] }),
      ]);
      toast.success(t.composer.live, { description: t.composer.disappears });
      onClose();
    } catch (error) {
      toast.error(t.composer.failed, { description: describeError(error) });
    } finally {
      setBusy(false);
    }
  };

  // -- rendering ----------------------------------------------------------------

  const context = {
    locale,
    threshold: access === "supporters" && minSupport ? formatUsd(minSupport) : null,
    postTitle: (address: string) => ownPosts.find((post) => post.address === address)?.title,
    labels: {
      support: t.common.support,
      supportersOnly: t.stories.supportersOnly,
      supporters: (amount: string) => t.stories.access.supporters(amount),
    },
    fontsVersion,
  };

  const audience = accessLabel(t, {
    access,
    minSupport: access === "supporters" && minSupport ? minSupport.toString() : "0",
  });

  const toolButton =
    "pressable flex size-11 items-center justify-center rounded-full text-ink hover:bg-white/10 disabled:pointer-events-none disabled:opacity-35";

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={e.title}
      className="fixed inset-0 z-40 flex flex-col bg-black select-none [-webkit-touch-callout:none]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.18, ease: [0.165, 0.84, 0.44, 1] }}
    >
      {/* Top bar: close, and the tools. */}
      <div className="pt-safe shrink-0">
        <div className="mx-auto flex h-14 w-full max-w-xl items-center gap-1 px-2">
          <button type="button" aria-label={e.close} onClick={requestClose} className={toolButton}>
            <X className="size-6" aria-hidden />
          </button>
          <span className="sr-only">{e.title}</span>
          <div className={clsx("ml-auto flex items-center gap-1", (!background || previewing) && "invisible")}>
            {background?.kind === "gradient" ? (
              <button type="button" aria-label={e.backgroundAria(e.gradients[background.gradient])} onClick={cycleGradient} className={toolButton}>
                <span
                  className="size-6 rounded-full shadow-[0_0_0_2px_rgb(255_255_255/0.85)]"
                  style={{ background: gradientCss(background.gradient) }}
                  aria-hidden
                />
              </button>
            ) : null}
            <button type="button" aria-label={e.addText} onClick={startNewText} className={toolButton}>
              <Type className="size-6" aria-hidden />
            </button>
            <button type="button" aria-label={e.stickers} onClick={() => setSheet("stickers")} className={toolButton}>
              <Sticker className="size-6" aria-hidden />
            </button>
            <button type="button" aria-label={e.undo} onClick={undo} disabled={history.length === 0} className={toolButton}>
              <Undo2 className="size-6" aria-hidden />
            </button>
          </div>
        </div>
      </div>

      {/* The canvas: a 9:16 frame fitted into whatever space is left. */}
      <div className="relative min-h-0 flex-1 [container-type:size]">
        {!background ? (
          <StartScreen
            onGallery={() => galleryInput.current?.click()}
            onCamera={() => cameraInput.current?.click()}
            onText={startText}
          />
        ) : (
          <div
            ref={frameEl}
            className={clsx(FRAME_CLASS, "touch-none rounded-none bg-section sm:rounded-2xl")}
            style={FRAME_STYLE}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
          >
            <Backdrop
              background={background}
              frame={frame}
              mediaRef={(element) => {
                mediaEl.current = element;
              }}
            />

            {layers.map((layer) =>
              draft?.id === layer.id ? null : (
                <div
                  key={layer.id}
                  data-layer={layer.id}
                  ref={(element) => {
                    if (element) layerEls.current.set(layer.id, element);
                    else layerEls.current.delete(layer.id);
                  }}
                  role="button"
                  tabIndex={previewing ? -1 : 0}
                  aria-label={e.layerAria(e.layerKinds[layer.type])}
                  aria-pressed={selected === layer.id}
                  onFocus={() => !previewing && setSelected(layer.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && layer.type === "text") editText(layer);
                  }}
                  className={clsx(
                    "outline-none transition-opacity duration-150 ease-[var(--ease-out)] starting:opacity-0 motion-reduce:transition-none",
                    previewing ? "pointer-events-none" : "cursor-grab active:cursor-grabbing",
                  )}
                  style={{ ...layerStyle(layer), ["--layer-scale" as string]: layer.scale } as CSSProperties}
                >
                  <LayerVisual layer={layer} context={context} />
                  {selected === layer.id && !previewing ? (
                    <Selection id={layer.id} onRemove={() => removeLayer(layer.id)} label={e.remove} />
                  ) : null}
                </div>
              ),
            )}

            {/* Centre lines, shown while a layer sticks to them. */}
            <span
              className={clsx(
                "pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-white/75 transition-opacity duration-100",
                guides.vertical ? "opacity-100" : "opacity-0",
              )}
              aria-hidden
            />
            <span
              className={clsx(
                "pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-white/75 transition-opacity duration-100",
                guides.horizontal ? "opacity-100" : "opacity-0",
              )}
              aria-hidden
            />

            {/* The trash appears while a layer is dragged; over it, it grows and turns red. */}
            <div
              ref={trashEl}
              className={clsx(
                "pointer-events-none absolute bottom-[4.5%] left-1/2 flex size-14 -translate-x-1/2 items-center justify-center rounded-full border transition-[opacity,transform,background-color,border-color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none",
                dragging ? "opacity-100" : "opacity-0",
                overTrash
                  ? "scale-125 border-danger bg-danger text-black motion-reduce:scale-100"
                  : "scale-100 border-white/40 bg-black/55 text-ink",
              )}
              aria-hidden
            >
              <Trash2 className="size-6" />
            </div>
            <span className="sr-only" aria-live="polite">
              {dragging ? e.trash : ""}
            </span>

            {previewing ? <PreviewChrome audience={access === "public" ? null : audience} /> : null}
          </div>
        )}

        <input
          ref={galleryInput}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(event) => {
            void pickFile(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        <input
          ref={cameraInput}
          type="file"
          accept="image/*,video/*"
          capture="environment"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(event) => {
            void pickFile(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </div>

      {/* Bottom bar: who can see it, preview, share. */}
      <div className="pb-safe shrink-0">
        <div className="mx-auto flex h-16 w-full max-w-xl items-center gap-2 px-3">
          {background ? (
            previewing ? (
              <Button variant="secondary" onClick={() => setPreviewing(false)}>
                {e.backToEdit}
              </Button>
            ) : (
              <button
                type="button"
                onClick={() => setSheet("audience")}
                className="pressable inline-flex h-11 min-w-0 items-center gap-1.5 rounded-full border border-line-strong px-3.5 text-[13px] font-medium text-ink hover:border-white/40 min-[400px]:gap-2 min-[400px]:px-4 min-[400px]:text-[14px]"
              >
                {/* The label already names the audience; the lock gives way on the narrowest phones. */}
                {access === "public" ? null : (
                  <Lock className="size-4 shrink-0 max-[399px]:hidden" aria-hidden />
                )}
                <span className="truncate">{audience}</span>
              </button>
            )
          ) : null}
          <div className="ml-auto flex items-center gap-2">
            {background && !previewing ? (
              <Button
                variant="ghost"
                icon={<Eye className="size-4" aria-hidden />}
                onClick={() => {
                  setSelected(null);
                  setPreviewing(true);
                }}
                className="max-[389px]:px-3"
              >
                <span className="max-[389px]:sr-only">{e.preview}</span>
              </Button>
            ) : null}
            {background ? (
              // On the narrowest phones the arrow gives its room to the audience next to it.
              <Button arrow loading={busy} onClick={() => void share()} className="max-[399px]:px-5 max-[399px]:[&>span:last-child]:hidden">
                {busy ? e.sharing : e.share}
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      {draft ? (
        <TextEditor
          draft={draft}
          frameWidth={frameWidth}
          onChange={setDraft}
          onDone={finishText}
        />
      ) : null}

      <StickerSheet
        open={sheet === "stickers"}
        onOpenChange={(open) => setSheet(open ? "stickers" : null)}
        onAdd={addLayer}
        posts={ownPosts}
      />
      <AudienceSheet
        open={sheet === "audience"}
        onOpenChange={(open) => setSheet(open ? "audience" : null)}
        access={access}
        onAccess={setAccess}
        threshold={threshold}
        onThreshold={setThreshold}
        post={gatePost}
        onPost={setGatePost}
        posts={ownPosts}
        onChain={onChain}
      />
      <DiscardSheet
        open={sheet === "discard"}
        onOpenChange={(open) => setSheet(open ? "discard" : null)}
        onDiscard={() => {
          setSheet(null);
          onClose();
        }}
      />
    </motion.div>
  );
}

// ---------------------------------------------------------------------------
// Pieces of the canvas
// ---------------------------------------------------------------------------

/** What the story starts from: a file, the camera, or words on the gradient. */
function StartScreen({ onGallery, onCamera, onText }: { onGallery: () => void; onCamera: () => void; onText: () => void }) {
  const e = useT().editor;
  return (
    <div className={clsx(FRAME_CLASS, "flex flex-col justify-end sm:rounded-2xl")} style={FRAME_STYLE}>
      <div className="absolute inset-0" style={{ background: gradientCss("night") }} aria-hidden />
      <div className="relative p-6 pb-8">
        <h2 className="display text-[34px]">{e.startTitle}</h2>
        <p className="mt-2 max-w-xs text-[15px] leading-snug text-white/75">{e.startBody}</p>
        <div className="mt-6 flex flex-col gap-2">
          <StartButton icon={<Images className="size-5" aria-hidden />} label={e.gallery} hint={e.formats} onClick={onGallery} />
          {/* A camera of its own only where there is one to hand: phones and tablets. */}
          <span className="pointer-fine:hidden">
            <StartButton icon={<Camera className="size-5" aria-hidden />} label={e.camera} onClick={onCamera} />
          </span>
          <StartButton icon={<Type className="size-5" aria-hidden />} label={e.text} hint={e.textHint} onClick={onText} />
        </div>
      </div>
    </div>
  );
}

function StartButton({ icon, label, hint, onClick }: { icon: ReactNode; label: string; hint?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="pressable flex w-full items-center gap-3 rounded-xl border border-white/20 bg-black/40 px-4 py-3.5 text-left hover:border-white/45"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-black">{icon}</span>
      <span className="min-w-0">
        <span className="block text-[16px] font-medium">{label}</span>
        {hint ? <span className="block truncate text-[12px] text-white/65">{hint}</span> : null}
      </span>
    </button>
  );
}

function Backdrop({
  background,
  frame,
  mediaRef,
}: {
  background: Background;
  frame: MediaFrame;
  mediaRef: (element: HTMLElement | null) => void;
}) {
  if (background.kind === "gradient") {
    return <div className="absolute inset-0" style={{ background: gradientCss(background.gradient) }} aria-hidden />;
  }
  const style = framedMediaStyle(frame, background.width, background.height);
  return background.kind === "image" ? (
    <img ref={mediaRef} src={background.url} alt="" draggable={false} style={style} className="pointer-events-none" />
  ) : (
    <video
      ref={mediaRef}
      src={background.url}
      style={style}
      className="pointer-events-none object-cover"
      muted
      loop
      autoPlay
      playsInline
    />
  );
}

/** The outline of the selected layer, with a corner handle and a remove button for the mouse. */
function Selection({ id, onRemove, label }: { id: string; onRemove: () => void; label: string }) {
  // Lines and controls keep their screen size whatever the layer's scale.
  const unscale = { transform: "scale(calc(1 / var(--layer-scale)))" } as CSSProperties;
  return (
    <>
      <span
        className="pointer-events-none absolute -inset-[2cqw] rounded-[2cqw] border-white/80"
        style={{ borderWidth: "calc(1.5px / var(--layer-scale))", borderStyle: "dashed" }}
        aria-hidden
      />
      <span
        data-handle={id}
        className="absolute -right-[2cqw] -bottom-[2cqw] hidden size-5 translate-x-1/2 translate-y-1/2 cursor-nwse-resize pointer-fine:block"
        aria-hidden
      >
        <span className="block size-full rounded-full border-2 border-black bg-white" style={unscale} />
      </span>
      <button
        type="button"
        data-no-gesture
        aria-label={label}
        onClick={onRemove}
        className="absolute -top-[2cqw] -left-[2cqw] hidden -translate-x-1/2 -translate-y-1/2 pointer-fine:block"
      >
        <span className="flex size-6 items-center justify-center rounded-full bg-white text-black" style={unscale}>
          <X className="size-3.5" aria-hidden />
        </span>
      </button>
    </>
  );
}

/** In preview, the story with the player's frame around it: progress, author, audience. */
function PreviewChrome({ audience }: { audience: string | null }) {
  const t = useT();
  const { address } = useWallet();
  const profile = useMyProfile();
  const author = profile.data ?? { wallet: address ?? "", username: null, displayName: null, avatarUrl: null };
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/60 to-transparent px-3 pt-2.5 pb-10">
      <div className="h-0.5 overflow-hidden rounded-full bg-white/30">
        <div className="h-full w-1/3 bg-white" />
      </div>
      <div className="mt-3 flex items-center gap-2.5">
        <Avatar author={author} size={30} />
        <span className="truncate text-[14px] font-medium drop-shadow">{handleOf(author)}</span>
        <span className="text-[12px] text-white/75 drop-shadow">{t.time.justNow}</span>
        {audience ? (
          <span className="eyebrow ml-auto flex items-center gap-1.5 rounded-sm bg-black/55 px-2 py-1 text-green">
            <Lock className="size-3" aria-hidden />
            {audience}
          </span>
        ) : null}
      </div>
      <p className="mt-3 text-[12px] text-white/70">{t.editor.previewHint}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Typing
// ---------------------------------------------------------------------------

const ALIGN_ICON = { center: AlignCenter, left: AlignLeft, right: AlignRight } as const;

/**
 * Typing on the canvas. The rest of the story dims; the words appear in the middle at the size
 * they will have, in the chosen style, colour, backing and alignment.
 */
function TextEditor({
  draft,
  frameWidth,
  onChange,
  onDone,
}: {
  draft: Draft;
  frameWidth: number;
  onChange: (draft: Draft) => void;
  onDone: () => void;
}) {
  const t = useT();
  const e = t.editor;
  const field = useRef<HTMLTextAreaElement>(null);
  const font = STORY_FONTS[draft.font];
  const width = frameWidth || 360;
  const fontSize = Math.max(18, width * font.size);
  const colors = textColors(draft);

  // The field grows with its text instead of scrolling.
  useEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [draft.text, draft.font, fontSize]);

  const AlignIcon = ALIGN_ICON[draft.align];
  const nextAlign = TEXT_ALIGNS[(TEXT_ALIGNS.indexOf(draft.align) + 1) % TEXT_ALIGNS.length]!;
  const nextBacking = TEXT_BACKINGS[(TEXT_BACKINGS.indexOf(draft.backing) + 1) % TEXT_BACKINGS.length]!;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/65 backdrop-blur-[2px]"
      onPointerDown={(event) => {
        // A tap outside the words finishes them, as on a phone.
        if (event.target === event.currentTarget) onDone();
      }}
    >
      <div className="pt-safe shrink-0">
        <div className="mx-auto flex h-14 w-full max-w-xl items-center gap-1 px-2">
          <button
            type="button"
            aria-label={e.alignAria(e.aligns[draft.align])}
            onClick={() => onChange({ ...draft, align: nextAlign })}
            className="pressable flex size-11 items-center justify-center rounded-full text-ink hover:bg-white/10"
          >
            <AlignIcon className="size-6" aria-hidden />
          </button>
          <button
            type="button"
            aria-label={e.backingAria(e.backings[draft.backing])}
            onClick={() => onChange({ ...draft, backing: nextBacking })}
            className={clsx(
              "pressable flex size-11 items-center justify-center rounded-full",
              draft.backing === "none" ? "text-ink hover:bg-white/10" : "bg-white text-black",
            )}
          >
            <Baseline className="size-6" aria-hidden />
          </button>
          <Button size="sm" className="ml-auto" icon={<Check className="size-4" aria-hidden />} onClick={onDone}>
            {e.done}
          </Button>
        </div>
        <div
          className="no-scrollbar mx-auto flex w-full max-w-xl gap-2 overflow-x-auto px-3 pb-2"
          role="radiogroup"
          aria-label={e.fontStyle}
        >
          {STORY_FONT_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={draft.font === key}
              onClick={() => onChange({ ...draft, font: key as StoryFont })}
              className={clsx(
                "pressable h-9 shrink-0 rounded-full border px-4 text-[14px]",
                draft.font === key ? "border-white bg-white text-black" : "border-white/30 text-ink hover:border-white/60",
              )}
              style={{
                fontFamily: STORY_FONTS[key].family === "mono" ? "var(--font-mono)" : "var(--font-sans)",
                fontWeight: STORY_FONTS[key].weight,
                textTransform: STORY_FONTS[key].upper ? "uppercase" : undefined,
              }}
            >
              {e.fonts[key]}
            </button>
          ))}
        </div>
      </div>

      <div
        className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto px-6"
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) onDone();
        }}
      >
        <textarea
          ref={field}
          value={draft.text}
          onChange={(event) => onChange({ ...draft, text: event.target.value.slice(0, 280) })}
          autoFocus
          rows={1}
          maxLength={280}
          placeholder={e.textPlaceholder}
          aria-label={e.textAria}
          enterKeyHint="enter"
          spellCheck
          className="block resize-none overflow-hidden rounded-[0.22em] px-[0.3em] leading-[1.2] outline-none placeholder:text-white/45"
          style={{
            // As wide as the text may run on the story, so lines break where they will.
            width: width * 0.84 + fontSize * 0.6,
            maxWidth: "100%",
            fontSize,
            fontFamily: font.family === "mono" ? "var(--font-mono)" : "var(--font-sans)",
            fontWeight: font.weight,
            letterSpacing: 0,
            textTransform: font.upper ? "uppercase" : undefined,
            textAlign: draft.align,
            color: colors.text,
            background: colors.backing ?? "transparent",
            caretColor: colors.text,
          }}
        />
      </div>

      <div className="pb-safe shrink-0">
        <div
          className="no-scrollbar mx-auto flex w-full max-w-xl justify-center-safe gap-2 overflow-x-auto px-3 py-3 min-[400px]:gap-2.5"
          role="radiogroup"
          aria-label={e.color}
        >
          {STORY_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              role="radio"
              aria-checked={draft.color === color}
              aria-label={e.colors[color as StoryColor]}
              onClick={() => onChange({ ...draft, color: color as StoryColor })}
              className={clsx(
                "pressable size-7 shrink-0 rounded-full min-[400px]:size-8",
                draft.color === color
                  ? "shadow-[0_0_0_2px_#000,0_0_0_4px_#fff]"
                  : "shadow-[inset_0_0_0_1.5px_rgb(255_255_255/0.6)]",
              )}
              style={{ background: color }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
