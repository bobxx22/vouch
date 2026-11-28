"use client";

/* eslint-disable @next/next/no-img-element */
import { useQueryClient } from "@tanstack/react-query";
import { clsx } from "clsx";
import { ChevronLeft, ChevronRight, Lock, Trash2, Volume2, VolumeX, X } from "lucide-react";
import {
  animate,
  AnimatePresence,
  motion,
  useDragControls,
  useMotionValue,
  useTransform,
} from "motion/react";
import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";

import { useUi } from "@/app/providers";
import { ContributeSheet } from "@/components/post/contribute-sheet";
import { TipSheet } from "@/components/profile/tip-sheet";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Tag } from "@/components/ui/chip";
import { figureSize } from "@/components/ui/figure";
import { Progress } from "@/components/ui/progress";
import { SafeText } from "@/components/ui/sensitive";
import { ShaderBackdrop } from "@/components/ui/shader-backdrop";
import { AppLink as Link } from "@/components/ui/sensitive";
import { api } from "@/lib/client/api";
import { describeError } from "@/lib/client/errors";
import { formatUsd, handleOf, percentOf, timeAgo } from "@/lib/client/format";
import { useEnsureSession, useSession, useWallet } from "@/lib/client/hooks";
import { useLocale, useT } from "@/lib/client/i18n";
import { usePost, useSupport } from "@/lib/client/posts";
import { useReduceMotion } from "@/lib/client/prefs";
import { framedMediaStyle } from "@/lib/client/story-canvas";
import { maskIfStreamer, useStreamer } from "@/lib/client/streamer";
import { useProfile } from "@/lib/client/profiles";
import { accessLabel, useStories } from "@/lib/client/stories";
import { LOCALE_TAGS } from "@/lib/i18n";
import { isInteractive, type StoryLayer } from "@/lib/shared/story-overlay";
import type { AuthorDto, StoryDto } from "@/lib/shared/types";

import { FRAME_CLASS, FRAME_STYLE, type LayerContext, LayerVisual, layerStyle } from "./layers";
import { storyBackground } from "./story-style";

const STILL_SECONDS = 6;
const MAX_VIDEO_SECONDS = 30;
/** A press shorter than this, without movement, is a tap; longer ones only pause. */
const TAP_MS = 260;
const DISMISS_DISTANCE = 120;
const DISMISS_VELOCITY = 650;

type Props = {
  /** Creators to play through, in order. */
  creators: AuthorDto[];
  startIndex?: number;
  open: boolean;
  onClose: () => void;
};

/**
 * Full-screen story player. Tap the right side for the next story, the left side for the
 * previous one, hold to pause, pull down to close.
 *
 * Stories the viewer may not open arrive from the server as a tiny blurred preview with no
 * media link at all; the player shows what unlocks them and takes the tip right here.
 */
export function StoryViewer({ creators, startIndex = 0, open, onClose }: Props) {
  // Portals need the document; the viewer only ever opens after a click, on the client.
  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>
      {open && creators.length > 0 ? (
        <Player
          key="story-player"
          creators={creators}
          startIndex={Math.min(startIndex, creators.length - 1)}
          onClose={onClose}
        />
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}

function Player({
  creators,
  startIndex,
  onClose,
}: {
  creators: AuthorDto[];
  startIndex: number;
  onClose: () => void;
}) {
  const reduceMotion = useReduceMotion();
  const t = useT();
  const queryClient = useQueryClient();
  const session = useSession();
  const { address: wallet } = useWallet();
  const { openWallet } = useUi();
  const ensureSession = useEnsureSession();

  const [creatorIndex, setCreatorIndex] = useState(startIndex);
  const [storyIndex, setStoryIndex] = useState<number | null>(null);
  const creator = creators[creatorIndex]!;

  // The server answers for the signed-in wallet; a wallet that is connected but not signed in
  // is treated as a stranger until it signs the sign-in message.
  const signedIn = Boolean(wallet) && session.wallet === wallet;
  const viewer = session.wallet;
  const stories = useStories(creator.wallet, viewer);
  const list = stories.data;

  // Entering a creator: start at their first unseen story. Decided once, when the list
  // arrives, so later refreshes (which mark stories as seen) cannot move the position.
  if (storyIndex === null && list) {
    const firstUnseen = list.findIndex((entry) => !entry.seen);
    setStoryIndex(firstUnseen === -1 ? 0 : firstUnseen);
  }

  const index = storyIndex === null || !list ? 0 : Math.min(storyIndex, Math.max(list.length - 1, 0));
  const story: StoryDto | undefined = list?.[index];
  const isOwn = Boolean(wallet) && wallet === creator.wallet;

  const [holding, setHolding] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [tipOpen, setTipOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState(true);
  // Media that finished loading, and how long each video runs.
  const [ready, setReady] = useState<Record<string, number>>({});
  // The natural size of each video, to frame it the way its creator did.
  const [videoSize, setVideoSize] = useState<Record<string, { width: number; height: number }>>({});
  // The post a story's support sticker opened, while its contribution sheet is up.
  const [supporting, setSupporting] = useState<string | null>(null);

  const close = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["story-tray"] });
    void queryClient.invalidateQueries({ queryKey: ["stories"] });
    onClose();
  }, [onClose, queryClient]);

  /** Playback position of the story on screen, 0..1. Drives the progress bar without renders. */
  const progress = useMotionValue(0);

  const goToCreator = useCallback((next: number) => {
    setCreatorIndex(next);
    setStoryIndex(null);
  }, []);

  const next = useCallback(() => {
    if (list && index < list.length - 1) setStoryIndex(index + 1);
    else if (creatorIndex < creators.length - 1) goToCreator(creatorIndex + 1);
    else close();
  }, [list, index, creatorIndex, creators.length, goToCreator, close]);

  const previous = useCallback(() => {
    if (index > 0) setStoryIndex(index - 1);
    else if (creatorIndex > 0) goToCreator(creatorIndex - 1);
    else progress.set(0);
  }, [index, creatorIndex, goToCreator, progress]);

  // -- playback --------------------------------------------------------------

  const onPlaybackEnd = useEffectEvent(() => next());

  const storyId = story?.id;
  // A creator whose stories all expired (or were deleted) has nothing to show: the timer for
  // them runs out at once, which moves on to the next creator.
  const empty = list !== undefined && list.length === 0;
  const playbackKey = storyId ?? (empty ? `empty:${creator.wallet}` : undefined);
  const unlocked = Boolean(story?.unlocked);
  // Streamer mode shows no story picture or video (it may show the creator), so nothing loads.
  const streamer = useStreamer();
  const needsMedia = unlocked && story?.kind !== "text" && !streamer;
  const mediaReady = !needsMedia || (storyId !== undefined && ready[storyId] !== undefined);
  const duration =
    story?.kind === "video" && storyId && ready[storyId] ? ready[storyId] : STILL_SECONDS;
  const playing =
    empty ||
    (unlocked && mediaReady && !holding && !dragging && !tipOpen && !busy && !supporting);

  // A story that turns from locked to unlocked while it is on screen (the viewer just tipped
  // or backed enough) gets a flash of light. Compared during render, not in an effect.
  const [lockSeen, setLockSeen] = useState<{ id?: string; unlocked: boolean }>({ id: storyId, unlocked });
  const [unlockFlash, setUnlockFlash] = useState<string | null>(null);
  if (lockSeen.id !== storyId || lockSeen.unlocked !== unlocked) {
    if (storyId && lockSeen.id === storyId && !lockSeen.unlocked && unlocked && !reduceMotion) {
      setUnlockFlash(storyId);
    }
    setLockSeen({ id: storyId, unlocked });
  }
  useEffect(() => {
    if (!unlockFlash) return;
    const timer = setTimeout(() => setUnlockFlash(null), 1900);
    return () => clearTimeout(timer);
  }, [unlockFlash]);

  useEffect(() => {
    progress.set(0);
  }, [playbackKey, progress]);

  useEffect(() => {
    if (!playbackKey || !playing) return;
    const remaining = (empty ? 0 : duration) * (1 - progress.get());
    const controls = animate(progress, 1, {
      duration: Math.max(remaining, 0.05),
      ease: "linear",
      onComplete: () => onPlaybackEnd(),
    });
    return () => controls.stop();
  }, [playbackKey, playing, duration, empty, progress]);

  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    if (playing) void element.play().catch(() => undefined);
    else element.pause();
  }, [playing, storyId]);

  // Opening a story marks it as seen (signed-in viewers only; strangers have no identity).
  useEffect(() => {
    if (!storyId || !unlocked || !viewer || isOwn) return;
    void api.markStorySeen(storyId).catch(() => undefined);
  }, [storyId, unlocked, viewer, isOwn]);

  // -- page-level behaviour ---------------------------------------------------

  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    root.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = overflow;
      before?.focus?.({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (tipOpen || supporting) return;
      if (event.key === "Escape") close();
      else if (event.key === "ArrowRight") next();
      else if (event.key === "ArrowLeft") previous();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tipOpen, supporting, close, next, previous]);

  // -- gestures --------------------------------------------------------------

  const y = useMotionValue(0);
  const scale = useTransform(y, [0, 420], reduceMotion ? [1, 1] : [1, 0.88]);
  const backdrop = useTransform(y, [0, 360], [1, 0.3]);
  const dragControls = useDragControls();
  const press = useRef<{ time: number; x: number; y: number } | null>(null);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    press.current = { time: performance.now(), x: event.clientX, y: event.clientY };
    setHolding(true);
    dragControls.start(event);
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    setHolding(false);
    const start = press.current;
    press.current = null;
    if (!start) return;
    const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y);
    if (performance.now() - start.time > TAP_MS || moved > 10) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (event.clientX - bounds.left < bounds.width * 0.32) previous();
    else next();
  };

  // -- actions on locked stories ---------------------------------------------

  const profile = useProfile(creator.wallet);
  const support = useSupport(signedIn ? wallet : undefined, creator.wallet);
  const supportTotal = BigInt(support.data?.supportTotal ?? "0");
  const threshold = BigInt(story?.minSupport ?? "0");
  const missing = threshold > supportTotal ? threshold - supportTotal : 0n;

  const signIn = async () => {
    if (!wallet) return openWallet();
    setBusy(true);
    try {
      await ensureSession();
    } finally {
      setBusy(false);
    }
  };

  const follow = async () => {
    setBusy(true);
    try {
      if (!(await ensureSession())) return;
      await api.follow(creator.wallet, true);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["stories"] }),
        queryClient.invalidateQueries({ queryKey: ["profile"] }),
        queryClient.invalidateQueries({ queryKey: ["me"] }),
      ]);
    } catch (error) {
      toast.error(t.stories.followFailed, { description: describeError(error) });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!story) return;
    setBusy(true);
    try {
      if (!(await ensureSession())) return;
      await api.deleteStory(story.id);
      toast.success(t.stories.deleted);
      const remaining = (list?.length ?? 1) - 1;
      await queryClient.invalidateQueries({ queryKey: ["stories"] });
      if (remaining <= 0) close();
      else setStoryIndex(Math.min(index, remaining - 1));
    } catch (error) {
      toast.error(t.stories.deleteFailed, { description: describeError(error) });
    } finally {
      setBusy(false);
    }
  };

  const text = story ? storyBackground(story.background) : storyBackground(null);

  return (
    <motion.div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label={t.stories.dialogAria(handleOf(creator))}
      tabIndex={-1}
      className="fixed inset-0 z-40 flex items-center justify-center outline-none"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18, ease: [0.165, 0.84, 0.44, 1] }}
    >
      <motion.div className="absolute inset-0 bg-black" style={{ opacity: backdrop }} aria-hidden />

      {/* Wide screens: arrows beside the story. */}
      <button
        type="button"
        onClick={previous}
        aria-label={t.stories.previous}
        className="pressable absolute left-[max(1rem,calc(50%-19rem))] z-10 hidden size-11 items-center justify-center rounded-full border border-line-strong text-ink hover:bg-white/10 md:flex"
      >
        <ChevronLeft className="size-5" aria-hidden />
      </button>
      <button
        type="button"
        onClick={next}
        aria-label={t.stories.next}
        className="pressable absolute right-[max(1rem,calc(50%-19rem))] z-10 hidden size-11 items-center justify-center rounded-full border border-line-strong text-ink hover:bg-white/10 md:flex"
      >
        <ChevronRight className="size-5" aria-hidden />
      </button>

      <motion.div
        className="relative h-dvh w-full touch-none overflow-hidden bg-section md:h-[min(92dvh,860px)] md:w-auto md:aspect-[9/16] md:rounded-2xl"
        style={{ y, scale }}
        drag="y"
        dragListener={false}
        dragControls={dragControls}
        dragMomentum={false}
        dragConstraints={{ top: 0 }}
        dragElastic={{ top: 0.12 }}
        onDragStart={() => setDragging(true)}
        onDragEnd={(_, info) => {
          setDragging(false);
          if (info.offset.y > DISMISS_DISTANCE || info.velocity.y > DISMISS_VELOCITY) {
            close();
          } else {
            void animate(y, 0, { type: "spring", duration: 0.4, bounce: 0.15, velocity: info.velocity.y });
          }
        }}
      >
        {/* The story itself */}
        <div className="absolute inset-0">
          {!story ? (
            <div className="size-full animate-pulse bg-white/6" />
          ) : !story.unlocked ? (
            <LockedBackdrop story={story} />
          ) : streamer && story.kind !== "text" ? (
            <div className="flex size-full items-center justify-center bg-section px-8">
              <p className="eyebrow text-center text-faint">{t.streamer.mediaHidden}</p>
            </div>
          ) : story.kind === "text" ? (
            <div
              className="flex size-full items-end p-6 pb-24"
              style={{ background: text.background, color: text.color } as CSSProperties}
            >
              <p
                className={clsx(
                  "display text-balance wrap-anywhere whitespace-pre-line",
                  (story.body?.length ?? 0) < 60
                    ? "text-[44px]"
                    : (story.body?.length ?? 0) < 140
                      ? "text-[32px]"
                      : "text-2xl",
                )}
              >
                <SafeText text={story.body ?? ""} />
              </p>
            </div>
          ) : story.overlay ? (
            // Made in the story editor: the whole 9:16 frame, never cropped, because what the
            // creator placed near an edge has to stay on screen.
            <div className="absolute inset-0 bg-black [container-type:size]">
              <div className={FRAME_CLASS} style={FRAME_STYLE}>
                {story.kind === "image" ? (
                  <img
                    key={story.id}
                    src={story.mediaUrl ?? undefined}
                    alt={story.body ?? ""}
                    draggable={false}
                    onLoad={() => setReady((map) => ({ ...map, [story.id]: STILL_SECONDS }))}
                    onError={() => setReady((map) => ({ ...map, [story.id]: STILL_SECONDS }))}
                    className={clsx(
                      "absolute inset-0 size-full object-cover transition-opacity duration-300",
                      ready[story.id] === undefined ? "opacity-0" : "opacity-100",
                    )}
                  />
                ) : (
                  <video
                    key={story.id}
                    ref={video}
                    src={story.mediaUrl ?? undefined}
                    aria-label={story.body ?? undefined}
                    playsInline
                    muted={muted}
                    preload="auto"
                    onLoadedMetadata={(event) => {
                      const element = event.currentTarget;
                      const seconds = element.duration;
                      setVideoSize((map) => ({
                        ...map,
                        [story.id]: { width: element.videoWidth, height: element.videoHeight },
                      }));
                      setReady((map) => ({
                        ...map,
                        [story.id]: Number.isFinite(seconds)
                          ? Math.min(Math.max(seconds, 1), MAX_VIDEO_SECONDS)
                          : STILL_SECONDS,
                      }));
                    }}
                    onError={() => setReady((map) => ({ ...map, [story.id]: STILL_SECONDS }))}
                    className="absolute inset-0 size-full object-cover"
                    style={
                      story.overlay.frame && videoSize[story.id]
                        ? framedMediaStyle(
                            story.overlay.frame,
                            videoSize[story.id]!.width,
                            videoSize[story.id]!.height,
                          )
                        : undefined
                    }
                  />
                )}
                {/* Decoration on a video (text, emoji, the clock) lies under the tap surface. */}
                {story.overlay.layers
                  .filter((layer) => !isInteractive(layer))
                  .map((layer) => (
                    <div key={layer.id} className="pointer-events-none" style={layerStyle(layer)} aria-hidden>
                      <ViewerLayerVisual layer={layer} story={story} />
                    </div>
                  ))}
              </div>
            </div>
          ) : story.kind === "image" ? (
            <img
              key={story.id}
              src={story.mediaUrl ?? undefined}
              alt=""
              draggable={false}
              onLoad={() => setReady((map) => ({ ...map, [story.id]: STILL_SECONDS }))}
              onError={() => setReady((map) => ({ ...map, [story.id]: STILL_SECONDS }))}
              className={clsx(
                "size-full object-cover transition-opacity duration-300",
                ready[story.id] === undefined ? "opacity-0" : "opacity-100",
              )}
            />
          ) : (
            <video
              key={story.id}
              ref={video}
              src={story.mediaUrl ?? undefined}
              playsInline
              muted={muted}
              preload="auto"
              onLoadedMetadata={(event) => {
                const seconds = event.currentTarget.duration;
                setReady((map) => ({
                  ...map,
                  [story.id]: Number.isFinite(seconds)
                    ? Math.min(Math.max(seconds, 1), MAX_VIDEO_SECONDS)
                    : STILL_SECONDS,
                }));
              }}
              onError={() => setReady((map) => ({ ...map, [story.id]: STILL_SECONDS }))}
              className="size-full object-cover"
            />
          )}
          {/* Keeps the header readable over any picture. */}
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-black/70 to-transparent"
            aria-hidden
          />
          {/* The moment a story opens because the viewer just gave enough: a short flash of
              the winner's light over it (none with reduced motion). */}
          {story && unlockFlash === story.id ? (
            <div className="unlock-flash pointer-events-none absolute inset-0 mix-blend-screen" aria-hidden>
              <ShaderBackdrop scene="burst" resolution={0.4} />
            </div>
          ) : null}
        </div>

        {/* Tap, hold and pull-down surface */}
        <div
          className="absolute inset-0"
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={() => {
            press.current = null;
            setHolding(false);
          }}
        />

        {/* Stickers that react to a tap lie above that surface, in the same frame. */}
        {story?.unlocked && !streamer && story.overlay && story.overlay.layers.some(isInteractive) ? (
          <div className="pointer-events-none absolute inset-0 [container-type:size]">
            <div className={FRAME_CLASS} style={FRAME_STYLE}>
              {story.overlay.layers.filter(isInteractive).map((layer) => (
                <StickerAction
                  key={layer.id}
                  layer={layer}
                  story={story}
                  onSupport={(post) => setSupporting(post)}
                  onNavigate={close}
                />
              ))}
            </div>
          </div>
        ) : null}

        {/* Header: progress, author, controls */}
        <div className="pt-safe pointer-events-none absolute inset-x-0 top-0 px-3">
          <div className="mt-2.5 flex gap-1" aria-hidden>
            {(list ?? []).map((entry, position) => (
              <div key={entry.id} className="h-0.5 flex-1 overflow-hidden rounded-full bg-white/30">
                {position < index ? (
                  <div className="size-full bg-white" />
                ) : position === index ? (
                  <motion.div className="size-full origin-left bg-white" style={{ scaleX: progress }} />
                ) : null}
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-center gap-2.5">
            <Link
              href={`/u/${creator.username ?? creator.wallet}`}
              onClick={close}
              className="pointer-events-auto flex min-w-[6.5rem] shrink items-center gap-2.5 rounded-lg"
            >
              <Avatar author={creator} size={34} />
              <span className="min-w-0">
                <span className="block truncate text-[14px] font-medium drop-shadow">
                  {handleOf(creator)}
                </span>
                {story ? (
                  <span className="block truncate text-[12px] text-white/75 drop-shadow">
                    {timeAgo(story.createdAt)}
                  </span>
                ) : null}
              </span>
            </Link>
            {story && story.access !== "public" ? (
              // The label can be long ("Supporters $1,000,000+"); it is the part that gives
              // way, so the author stays readable and the buttons stay on screen.
              <Tag
                tone={story.unlocked ? "green" : "neutral"}
                icon={<Lock className="size-3 shrink-0" aria-hidden />}
                yields
                onMedia
              >
                {accessLabel(t, story)}
              </Tag>
            ) : null}

            <div className="pointer-events-auto ml-auto flex shrink-0 items-center">
              {story?.kind === "video" && story.unlocked ? (
                <IconButton
                  label={muted ? t.stories.soundOn : t.stories.soundOff}
                  onClick={() => setMuted((value) => !value)}
                >
                  {muted ? <VolumeX className="size-5" aria-hidden /> : <Volume2 className="size-5" aria-hidden />}
                </IconButton>
              ) : null}
              {isOwn && story ? (
                <IconButton label={t.stories.deleteStory} onClick={() => void remove()}>
                  <Trash2 className="size-5" aria-hidden />
                </IconButton>
              ) : null}
              <IconButton label={t.stories.close} onClick={close}>
                <X className="size-6" aria-hidden />
              </IconButton>
            </div>
          </div>
        </div>

        {/* What unlocks a locked story */}
        {story && !story.unlocked ? (
          <div className="pb-safe absolute inset-x-0 bottom-0 px-5">
            {/* A size container, so the threshold can be set as large as its digits allow. */}
            <div className="pb-6 [container-type:inline-size]">
              {/* The lock wears the gradient of the story ring: what waits behind it is a story. */}
              <span
                className="inline-flex size-11 items-center justify-center rounded-full bg-[linear-gradient(135deg,var(--color-purple),var(--color-green))] text-black"
                aria-hidden
              >
                <Lock className="size-5" />
              </span>

              {story.access === "supporters" ? (
                <>
                  <p className="eyebrow mt-5 text-white/75">{t.stories.supportersOnly}</p>
                  <p
                    className="stat mt-2 text-[64px]"
                    style={figureSize(formatUsd(story.minSupport), 64, 96, 28)}
                  >
                    {formatUsd(story.minSupport)}
                  </p>
                  <p className="mt-2 max-w-xs text-[15px] leading-snug text-white/80">
                    {t.stories.supportersBody(handleOf(creator))}
                  </p>
                  {signedIn ? (
                    <div className="mt-4 max-w-xs">
                      <Progress
                        percent={percentOf(supportTotal, threshold)}
                        tone="green"
                        label={t.stories.progressAria}
                      />
                      <p className="mt-2 text-[13px] text-white/80">
                        {t.stories.youAreAt(
                          <span className="nums font-medium text-ink">{formatUsd(supportTotal)}</span>,
                        )}
                      </p>
                    </div>
                  ) : null}
                  <div className="mt-5">
                    {signedIn ? (
                      <Button full size="lg" onClick={() => setTipOpen(true)}>
                        {t.stories.tipToUnlock(formatUsd(missing > 0n ? missing : threshold))}
                      </Button>
                    ) : (
                      <Button full size="lg" loading={busy} onClick={() => void signIn()}>
                        {wallet ? t.stories.signInToCheck : t.common.connectWallet}
                      </Button>
                    )}
                  </div>
                </>
              ) : story.access === "followers" ? (
                <>
                  <p className="display mt-4 text-[34px] wrap-anywhere">{t.stories.followersOnly}</p>
                  <p className="mt-2 max-w-xs text-[15px] leading-snug text-white/80">
                    {t.stories.followersBody(handleOf(creator))}
                  </p>
                  <div className="mt-5">
                    <Button full size="lg" loading={busy} onClick={() => void (wallet ? follow() : openWallet())}>
                      {wallet ? t.stories.followHandle(handleOf(creator)) : t.common.connectWallet}
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <p className="display mt-4 text-[34px] wrap-anywhere">{t.stories.backersOnly}</p>
                  <p className="mt-2 max-w-xs text-[15px] leading-snug text-white/80">
                    {t.stories.backersBody(handleOf(creator))}
                  </p>
                  <div className="mt-5">
                    {signedIn && story.post ? (
                      <Link href={`/p/${story.post}`} onClick={close}>
                        <Button full size="lg">
                          {t.stories.openPost}
                        </Button>
                      </Link>
                    ) : (
                      <Button full size="lg" loading={busy} onClick={() => void signIn()}>
                        {wallet ? t.stories.signInToCheck : t.common.connectWallet}
                      </Button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        ) : null}
      </motion.div>

      <SupportFromStory address={supporting} onClose={() => setSupporting(null)} />
      <TipSheet
        creator={creator}
        creatorOnChain={profile.data?.profile.onChain ?? true}
        open={tipOpen}
        onOpenChange={setTipOpen}
        suggested={missing > 0n ? missing : threshold}
        reason={
          story?.access === "supporters"
            ? t.stories.tipReason(formatUsd(story.minSupport))
            : undefined
        }
      />
    </motion.div>
  );
}

function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="pressable flex size-11 items-center justify-center rounded-full text-ink drop-shadow hover:bg-white/12"
    >
      {children}
    </button>
  );
}

/** A locked story: only the tiny blurred preview the creator's browser produced. */
function LockedBackdrop({ story }: { story: StoryDto }) {
  const style = storyBackground(story.background);
  return (
    <div className="absolute inset-0 overflow-hidden bg-section">
      {story.preview ? (
        <img
          src={story.preview}
          alt=""
          draggable={false}
          className="size-full scale-125 object-cover blur-2xl"
        />
      ) : (
        <div className="size-full opacity-50" style={{ background: style.background }} />
      )}
      <div className="absolute inset-0 bg-black/30" />
      <div className="scrim-b absolute inset-0" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Layers of stories made in the editor
// ---------------------------------------------------------------------------

function useLayerContext(story: StoryDto, postTitle?: string): LayerContext {
  const t = useT();
  const locale = LOCALE_TAGS[useLocale()];
  return {
    locale,
    threshold: story.access === "supporters" ? formatUsd(story.minSupport) : null,
    postTitle: () => postTitle,
    labels: {
      support: t.common.support,
      supportersOnly: t.stories.supportersOnly,
      supporters: (amount: string) => t.stories.access.supporters(amount),
    },
  };
}

function ViewerLayerVisual({ layer, story }: { layer: StoryLayer; story: StoryDto }) {
  const context = useLayerContext(story);
  return <LayerVisual layer={layer} context={context} />;
}

/**
 * A sticker as the viewer meets it: Support opens the contribution sheet of its post, a
 * mention opens the profile, a link opens the page in a new tab. The badge only informs.
 */
function StickerAction({
  layer,
  story,
  onSupport,
  onNavigate,
}: {
  layer: StoryLayer;
  story: StoryDto;
  onSupport: (post: string) => void;
  onNavigate: () => void;
}) {
  const t = useT();
  const post = usePost(layer.type === "donate" ? layer.post : undefined);
  const context = useLayerContext(story, post.data?.post.title);
  const visual = <LayerVisual layer={layer} context={context} />;
  // The sticker owns its taps: they must not also move the story on or pause it.
  const own = {
    onPointerDown: (event: ReactPointerEvent) => event.stopPropagation(),
    onPointerUp: (event: ReactPointerEvent) => event.stopPropagation(),
    className: "pointer-events-auto block rounded-[2cqw] outline-offset-4",
    style: layerStyle(layer),
  };
  switch (layer.type) {
    case "donate":
      return (
        <button
          type="button"
          {...own}
          aria-label={t.stories.supportSticker(maskIfStreamer(post.data?.post.title ?? t.common.support))}
          onClick={() => onSupport(layer.post)}
        >
          {visual}
        </button>
      );
    case "mention":
      return (
        <Link href={`/u/${layer.username}`} {...own} onClick={onNavigate}>
          {visual}
        </Link>
      );
    case "link":
      return (
        <a href={layer.url} target="_blank" rel="noopener noreferrer nofollow" {...own}>
          {visual}
        </a>
      );
    default:
      return (
        <span {...own} className="pointer-events-none block">
          {visual}
        </span>
      );
  }
}

/** The contribution sheet for the post a story's support sticker points to. */
function SupportFromStory({ address, onClose }: { address: string | null; onClose: () => void }) {
  const post = usePost(address ?? undefined);
  return (
    <ContributeSheet
      post={post.data?.post ?? null}
      open={Boolean(address && post.data)}
      onOpenChange={(open) => !open && onClose()}
    />
  );
}
