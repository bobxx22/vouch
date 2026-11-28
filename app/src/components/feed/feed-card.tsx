"use client";

/* eslint-disable @next/next/no-img-element */
import { clsx } from "clsx";
import { Clock, HandCoins, Heart, MessageCircle, Send, Volume2, VolumeX } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";

import { AuctionBars, FundingFigure, PostBackdrop } from "@/components/post/post-bits";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Countdown } from "@/components/ui/misc";
import { Progress } from "@/components/ui/progress";
import { AppLink as Link, useAppNavigate } from "@/components/ui/sensitive";
import { formatCount, handleOf, percentOf, timeAgo } from "@/lib/client/format";
import { useT } from "@/lib/client/i18n";
import { useReduceMotion } from "@/lib/client/prefs";
import { maskIfStreamer, useStreamer } from "@/lib/client/streamer";
import type { PostDto } from "@/lib/shared/types";

import { type FocusTracker, useFocusTarget, useIsFocused } from "./focus";
import { Highlight } from "./search";

/** Two taps closer than this are a double tap (a like); a single tap opens the post. */
const DOUBLE_TAP_MS = 280;

type CardProps = {
  post: PostDto;
  tracker: FocusTracker;
  onSupport: (post: PostDto) => void;
  onShare: (post: PostDto) => void;
  onLike: (post: PostDto, liked: boolean) => void;
};

/**
 * One post of the list view, in the structure people know from photo feeds: who and when,
 * the picture, a row of actions, then the words. The money sits between the actions and the
 * words as the largest type on the card, because on Vouch it is what the post is about.
 *
 * On phones the picture runs edge to edge; from the tablet width up the card is a framed
 * panel. Only the card in focus plays its video and wears the gradient on its funding bar.
 */
export const FeedCard = memo(function FeedCard({ post, tracker, onSupport, onShare, onLike }: CardProps) {
  const t = useT();
  const navigate = useAppNavigate();
  const focused = useIsFocused(tracker, post.address);
  const ref = useFocusTarget(tracker, post.address);
  const href = `/p/${post.address}`;
  const profileHref = `/u/${post.author.username ?? post.author.wallet}`;
  const streamer = useStreamer();
  const hasMedia = !streamer && Boolean(post.content?.media[0]);
  const liked = Boolean(post.liked);

  // A burst of the heart over the picture, once per double tap.
  const [burst, setBurst] = useState(0);
  const lastTap = useRef(0);
  const openTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(openTimer.current), []);

  const onMediaTap = () => {
    const now = performance.now();
    if (now - lastTap.current < DOUBLE_TAP_MS) {
      clearTimeout(openTimer.current);
      lastTap.current = 0;
      setBurst((count) => count + 1);
      // A double tap only ever likes, as in every photo feed; the heart below undoes it.
      if (!liked) onLike(post, true);
      return;
    }
    lastTap.current = now;
    openTimer.current = setTimeout(() => navigate.push(href), DOUBLE_TAP_MS);
  };

  return (
    <article
      ref={ref}
      data-post={post.address}
      aria-label={maskIfStreamer(post.title)}
      className={clsx(
        // Cards far off screen skip rendering; their last measured height holds their place.
        "[contain-intrinsic-size:auto_760px] [content-visibility:auto]",
        "border-b border-line pb-6 sm:overflow-hidden sm:rounded-2xl sm:border sm:bg-section sm:pb-5",
      )}
    >
      <header className="flex items-center gap-3 py-3 sm:px-4">
        <Link href={profileHref} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg">
          <Avatar author={post.author} size={36} />
          <span className="min-w-0">
            <span className="block truncate text-[14px] font-medium">{handleOf(post.author)}</span>
            <span className="block truncate text-[12px] text-muted">
              {t.post.kinds[post.kind]} · {timeAgo(post.createdTs)}
            </span>
          </span>
        </Link>
        <span className="eyebrow flex shrink-0 items-center gap-1.5 text-faint">
          <Clock className="size-3.5" aria-hidden />
          <span className="sr-only">{t.feed.closesIn}</span>
          <Countdown to={post.deadlineTs} />
        </span>
      </header>

      <div
        // The picture is a gesture surface, not a control: the title below and the actions
        // are the keyboard's way in.
        onClick={onMediaTap}
        className="relative -mx-4 aspect-[4/5] cursor-pointer overflow-hidden bg-section select-none sm:mx-0"
      >
        <FeedMedia post={post} focused={focused} />
        <HeartBurst burst={burst} />
      </div>

      <div className="sm:px-4">
        <div className="@container -ml-2.5 flex items-center gap-0.5 pt-1.5">
          <button
            type="button"
            onClick={() => onLike(post, !liked)}
            aria-pressed={liked}
            aria-label={liked ? t.feed.unlikeAria : t.feed.likeAria}
            className="pressable inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-full px-2.5 text-ink hover:bg-white/6"
          >
            <LikeHeart liked={liked} />
            <span className="nums text-[14px] font-medium">{formatCount(post.likes)}</span>
          </button>
          <Link
            href={`${href}#comments`}
            aria-label={t.feed.commentsAria(post.comments)}
            className="pressable inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-full px-2.5 text-ink hover:bg-white/6"
          >
            <MessageCircle className="size-6" aria-hidden />
            <span className="nums text-[14px] font-medium" aria-hidden>
              {formatCount(post.comments)}
            </span>
          </Link>
          <button
            type="button"
            onClick={() => onShare(post)}
            aria-label={t.feed.shareAria}
            className="pressable inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink hover:bg-white/6"
          >
            <Send className="size-6" aria-hidden />
          </button>
          {/* The row is its own size container: on the narrowest phones the label gives way to
              the icon, and with five-digit counts beside it the label shortens rather than
              pushing the row off the card. */}
          <Button
            size="sm"
            variant="secondary"
            aria-label={t.common.support}
            className="ml-auto !min-w-0 !shrink @max-[21rem]:px-3"
            icon={<HandCoins className="size-4" aria-hidden />}
            onClick={() => onSupport(post)}
          >
            <span className="min-w-0 truncate @max-[21rem]:sr-only" aria-hidden>
              {t.common.support}
            </span>
          </Button>
        </div>

        {/* The money, as the largest type on the card; it opens the post. */}
        <Link href={href} className="mt-3 block rounded-lg" aria-label={t.feed.openPost(maskIfStreamer(post.title))}>
          <FundingFigure post={post} />
          {post.kind === "auction" ? (
            <AuctionBars post={post} rows={3} phoneRows={3} />
          ) : (
            <Progress
              className="mt-3.5"
              percent={percentOf(post.raisedAmount, post.goalAmount)}
              tone={focused ? "gradient" : "muted"}
              label={t.post.funded}
            />
          )}
        </Link>

        {hasMedia ? (
          <h2 className="display mt-4 text-[20px] text-balance wrap-anywhere">
            <Link href={href} className="rounded-sm hover:underline">
              <Highlight text={post.title} />
            </Link>
          </h2>
        ) : null}
        <Caption post={post} />

        {post.comments > 0 ? (
          <Link
            href={`${href}#comments`}
            className="mt-2 inline-block rounded-sm text-[14px] text-muted transition-colors duration-200 hover:text-ink"
          >
            {t.feed.viewComments(post.comments, formatCount(post.comments))}
          </Link>
        ) : null}
      </div>
    </article>
  );
});

/** The description under the card: two lines, and "more" to read the rest in place. */
function Caption({ post }: { post: PostDto }) {
  const t = useT();
  const text = post.content?.description?.trim();
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const body = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    const element = body.current;
    if (!element || expanded) return;
    const measure = () => setOverflows(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text, expanded]);

  if (!text) return null;
  return (
    <div className="mt-2.5">
      <p
        ref={body}
        className={clsx(
          "text-[15px] leading-relaxed wrap-anywhere whitespace-pre-line text-ink/85",
          !expanded && "line-clamp-2",
        )}
      >
        <span className="font-medium text-ink">{handleOf(post.author)}</span> <Highlight text={text} />
      </p>
      {overflows && !expanded ? (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="rounded-sm text-[14px] font-medium text-muted transition-colors duration-200 hover:text-ink"
        >
          {t.feed.more}
        </button>
      ) : null}
    </div>
  );
}

/** The heart of the action row. Filled when liked, with a short pop when it fills. */
function LikeHeart({ liked }: { liked: boolean }) {
  const reduceMotion = useReduceMotion();
  return (
    <motion.span
      className="inline-flex"
      animate={liked && !reduceMotion ? { scale: [1, 1.22, 1] } : { scale: 1 }}
      transition={{ duration: 0.32, ease: [0.165, 0.84, 0.44, 1] }}
    >
      <Heart
        className={clsx("size-6 transition-colors duration-200", liked && "fill-[#ff5c7a] text-[#ff5c7a]")}
        aria-hidden
      />
    </motion.span>
  );
}

/** The large heart that pops over the picture on a double tap. */
function HeartBurst({ burst }: { burst: number }) {
  const reduceMotion = useReduceMotion();
  // The number of the burst that has finished; the one after it is on screen until then.
  const [finished, setFinished] = useState(0);
  useEffect(() => {
    if (burst === 0) return;
    const timer = setTimeout(() => setFinished(burst), reduceMotion ? 500 : 700);
    return () => clearTimeout(timer);
  }, [burst, reduceMotion]);
  const shown = burst !== finished ? burst : 0;
  return (
    <AnimatePresence>
      {shown ? (
        <motion.span
          key={shown}
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.4 }}
          animate={reduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 1.15 }}
          transition={{ type: "spring", duration: 0.35, bounce: 0.35 }}
          aria-hidden
        >
          <Heart className="size-24 fill-white text-white drop-shadow-[0_8px_24px_rgb(0_0_0/0.45)]" />
        </motion.span>
      ) : null}
    </AnimatePresence>
  );
}

// ---------------------------------------------------------------------------
// Media
// ---------------------------------------------------------------------------

/**
 * The 4:5 picture of a card: the post's image or video, or, without one, its title set large
 * on the glow of its kind. Pictures load lazily; a video gets its source only when the card
 * comes near the screen, and plays only while its card is the one in focus.
 */
function FeedMedia({ post, focused }: { post: PostDto; focused: boolean }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  // Streamer mode: no picture or video of a post (it may show who is asking).
  const streamer = useStreamer();
  const first = streamer ? undefined : post.content?.media[0];
  const media = first && first.url !== failedUrl ? first : undefined;

  if (media?.kind === "image") {
    return (
      <img
        src={media.url}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        sizes="(min-width: 640px) 520px, 100vw"
        onError={() => setFailedUrl(media.url)}
        className="absolute inset-0 size-full object-cover"
      />
    );
  }
  if (media?.kind === "video") {
    return <FeedVideo src={media.url} active={focused} onError={() => setFailedUrl(media.url)} />;
  }
  return <TitleArt post={post} />;
}

/** A post without a picture: the generated glow of its kind with the title set large on it. */
function TitleArt({ post }: { post: PostDto }) {
  const length = Array.from(post.title).length;
  // The box is a size container: the title scales with the card, shorter titles larger.
  const size =
    length <= 28
      ? "clamp(30px, 11cqw, 52px)"
      : length <= 56
        ? "clamp(26px, 8.6cqw, 42px)"
        : "clamp(22px, 6.8cqw, 34px)";
  return (
    <div className="absolute inset-0 [container-type:inline-size]">
      <PostBackdrop post={post} />
      <div className="relative flex h-full items-end p-5 pb-6 sm:p-6">
        <p className="display line-clamp-5 text-balance wrap-anywhere" style={{ fontSize: size }}>
          <Highlight text={post.title} />
        </p>
      </div>
    </div>
  );
}

function FeedVideo({ src, active, onError }: { src: string; active: boolean; onError: () => void }) {
  const t = useT();
  const reduceMotion = useReduceMotion();
  const video = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false);
  const [muted, setMuted] = useState(true);

  // The source is set when the card is within a screen or two, never earlier.
  useEffect(() => {
    const element = video.current;
    if (!element || near) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: "150% 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [near]);

  useEffect(() => {
    const element = video.current;
    if (!element || !near) return;
    // Motion that starts by itself is what reduced motion asks to avoid: the video waits
    // for a tap on its sound button instead.
    if (active && !reduceMotion) void element.play().catch(() => undefined);
    else element.pause();
  }, [active, near, reduceMotion]);

  return (
    <>
      <video
        ref={video}
        src={near ? src : undefined}
        muted={muted}
        loop
        playsInline
        preload={near ? "metadata" : "none"}
        onError={onError}
        className="absolute inset-0 size-full object-cover"
      />
      <button
        type="button"
        onClick={(event) => {
          // The sound button is not part of the tap surface around it.
          event.stopPropagation();
          setMuted((value) => !value);
          if (reduceMotion) void video.current?.play().catch(() => undefined);
        }}
        aria-label={muted ? t.stories.soundOn : t.stories.soundOff}
        className="on-media pressable absolute right-3 bottom-3 flex size-9 items-center justify-center rounded-full text-ink"
      >
        {muted ? <VolumeX className="size-4" aria-hidden /> : <Volume2 className="size-4" aria-hidden />}
      </button>
    </>
  );
}
