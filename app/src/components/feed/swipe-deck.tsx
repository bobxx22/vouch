"use client";

import { clsx } from "clsx";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { forwardRef, useImperativeHandle, useRef } from "react";

import { PostCard } from "@/components/post/post-card";
import { useT } from "@/lib/client/i18n";
import { useReduceMotion } from "@/lib/client/prefs";
import type { PostDto } from "@/lib/shared/types";

/** A drag past this distance, or a flick faster than the velocity below, commits the swipe. */
const SWIPE_DISTANCE = 110;
const SWIPE_VELOCITY = 550;

export type DeckHandle = {
  /** Throws the top card away to the left (skip) or right (after a contribution). */
  dismiss: (direction: -1 | 1) => void;
};

type DeckProps = {
  /** Remaining posts; the first one is on top. */
  posts: PostDto[];
  /** The top card left the deck. */
  onAdvance: () => void;
  /** Swipe right: the viewer wants to support the top post. */
  onSupport: (post: PostDto) => void;
  onOpen: (post: PostDto) => void;
};

/**
 * Swipe deck: left skips, right opens the contribution sheet, a tap opens the post.
 *
 * While the finger is down the card follows it 1:1 through a motion value (no React state,
 * no easing). On release a spring takes over, seeded with the release velocity, so a flick
 * and a slow drag land differently and either can be caught again mid-flight.
 */
export const SwipeDeck = forwardRef<DeckHandle, DeckProps>(function SwipeDeck(
  { posts, onAdvance, onSupport, onOpen },
  ref,
) {
  const topRef = useRef<DeckHandle>(null);
  useImperativeHandle(ref, () => ({ dismiss: (direction) => topRef.current?.dismiss(direction) }));

  const [top, next] = posts;
  if (!top) return null;

  return (
    <div className="relative size-full">
      {next ? (
        <div key={next.address} className="absolute inset-0 origin-bottom scale-[0.95] translate-y-3 opacity-70">
          <PostCard post={next} />
        </div>
      ) : null}
      <SwipeCard
        key={top.address}
        ref={topRef}
        post={top}
        onAdvance={onAdvance}
        onSupport={() => onSupport(top)}
        onOpen={() => onOpen(top)}
      />
    </div>
  );
});

type CardProps = {
  post: PostDto;
  onAdvance: () => void;
  onSupport: () => void;
  onOpen: () => void;
};

const SwipeCard = forwardRef<DeckHandle, CardProps>(function SwipeCard(
  { post, onAdvance, onSupport, onOpen },
  ref,
) {
  const reduceMotion = useReduceMotion();
  const t = useT();
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-280, 0, 280], reduceMotion ? [0, 0, 0] : [-6, 0, 6]);
  const supportOpacity = useTransform(x, [24, 120], [0, 1]);
  const skipOpacity = useTransform(x, [-120, -24], [1, 0]);
  const leaving = useRef(false);

  const dismiss = (direction: -1 | 1, velocity = 0) => {
    if (leaving.current) return;
    leaving.current = true;
    const distance = (typeof window === "undefined" ? 800 : window.innerWidth) + 240;
    if (reduceMotion) {
      onAdvance();
      return;
    }
    void animate(x, direction * distance, {
      type: "spring",
      stiffness: 220,
      damping: 28,
      velocity,
      restDelta: 40,
    }).then(onAdvance);
  };

  useImperativeHandle(ref, () => ({ dismiss: (direction) => dismiss(direction) }));

  const settle = (velocity: number) => {
    // Bounce only because the card was thrown; a button press would settle without it.
    void animate(x, 0, { type: "spring", duration: 0.45, bounce: 0.2, velocity });
  };

  return (
    <motion.div
      className="absolute inset-0 cursor-grab touch-pan-y outline-none active:cursor-grabbing"
      style={{ x, rotate }}
      drag="x"
      dragMomentum={false}
      dragElastic={1}
      onDragEnd={(_, info) => {
        const { offset, velocity } = info;
        if (offset.x < -SWIPE_DISTANCE || velocity.x < -SWIPE_VELOCITY) {
          dismiss(-1, velocity.x);
        } else if (offset.x > SWIPE_DISTANCE || velocity.x > SWIPE_VELOCITY) {
          // Supporting opens a sheet; the card comes back and stays until the sheet is done.
          settle(velocity.x);
          onSupport();
        } else {
          settle(velocity.x);
        }
      }}
      onTap={() => {
        if (Math.abs(x.get()) < 6) onOpen();
      }}
      initial={reduceMotion ? { opacity: 0 } : { scale: 0.95, y: 12, opacity: 0.7 }}
      animate={{ scale: 1, y: 0, opacity: 1 }}
      transition={{ type: "spring", duration: 0.35, bounce: 0 }}
    >
      <PostCard post={post} emphasis />
      <SwipeStamp opacity={supportOpacity} side="left" tone="action">
        {t.common.support}
      </SwipeStamp>
      <SwipeStamp opacity={skipOpacity} side="right" tone="neutral">
        {t.common.skip}
      </SwipeStamp>
    </motion.div>
  );
});

function SwipeStamp({
  opacity,
  side,
  tone,
  children,
}: {
  opacity: ReturnType<typeof useTransform<number, number>>;
  side: "left" | "right";
  tone: "action" | "neutral";
  children: string;
}) {
  return (
    <motion.div
      aria-hidden
      style={{ opacity }}
      className={clsx(
        "pointer-events-none absolute top-16 flex h-11 items-center rounded-full px-5 text-[17px] font-medium tracking-[-0.01em]",
        side === "left" ? "left-5" : "right-5",
        // What letting go will do: the action in white, the dismissal on a dark backing.
        tone === "action" ? "bg-white text-black" : "on-media text-ink",
      )}
    >
      {children}
    </motion.div>
  );
}
