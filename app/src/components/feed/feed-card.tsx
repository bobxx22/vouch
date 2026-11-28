"use client";

/* eslint-disable @next/next/no-img-element */
import { clsx } from "clsx";
import {
  Clock,
  Disc3,
  HandCoins,
  Heart,
  Lock,
  MessageCircle,
  Send,
  ShieldCheck,
  Volume2,
  VolumeX,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";

import { AuctionBars, FundingFigure, KindMark, PostBackdrop } from "@/components/post/post-bits";
import { PostMenu } from "@/components/post/post-menu";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Countdown } from "@/components/ui/misc";
import { Progress } from "@/components/ui/progress";
import { AppLink as Link, useAppNavigate } from "@/components/ui/sensitive";
import { formatCount, formatUsd, handleOf, percentOf, timeAgo } from "@/lib/client/format";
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
 * One post of the card view: who, what kind and when, the title, the picture (or the start
 * of the words, like a text post), then the money with its terms, and the actions last.
 * The whole card fits on one screen, on a phone and on a computer: a picture is never taller
 * than a little over half of the window, and a picture of another shape is fitted on a
 * blurred copy of itself instead of being cropped.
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
  const media = streamer ? undefined : post.content?.media[0];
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
        "[contain-intrinsic-size:auto_620px] [content-visibility:auto]",
        "border-b border-line pb-5 sm:overflow-hidden sm:rounded-2xl sm:border sm:bg-section sm:pb-4",
      )}
    >
      <header className="flex items-center gap-3 pt-3 pb-2 sm:pl-4 sm:pr-2">
        <Link href={profileHref} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg">
          <Avatar author={post.author} size={36} />
          <span className="min-w-0">
            <span className="block truncate text-[14px] font-medium">{handleOf(post.author)}</span>
            {/* The kind leads, in its colour: what sort of post this is comes before when. */}
            <span className="flex min-w-0 items-center gap-1 text-[12px] text-muted">
              <KindMark kind={post.kind} className="font-medium text-ink/85" />
              <span aria-hidden>·</span>
              <span className="truncate">{timeAgo(post.createdTs)}</span>
            </span>
          </span>
        </Link>
        <PostMenu post={post} onShare={onShare} className="-mr-2 sm:mr-0" />
      </header>

      <div className="sm:px-4">
        <h2 className="display line-clamp-3 text-[19px] text-balance wrap-anywhere sm:text-[21px]">
          <Link href={href} className="rounded-sm hover:underline">
            <Highlight text={post.title} />
          </Link>
        </h2>
        {/* No picture: the start of the words, like a text post, instead of an empty frame. */}
        {media ? null : <Caption post={post} lines={4} withHandle={false} />}
      </div>

      {media ? (
        <div
          // The picture is a gesture surface, not a control: the title above and the actions
          // below are the keyboard's way in.
          onClick={onMediaTap}
          // An explicit width keeps the frame full-width when the height limit kicks in (with
          // `auto` the browser would narrow it to keep the ratio); the picture is fitted inside.
          className="relative -mx-4 mt-3 w-[calc(100%+2rem)] cursor-pointer overflow-hidden bg-section select-none sm:mx-0 sm:w-full"
          style={{
            aspectRatio: media.width && media.height ? `${media.width} / ${media.height}` : "4 / 3",
            maxHeight: "min(55dvh, 640px)",
            minHeight: "180px",
          }}
        >
          <FeedMedia post={post} focused={focused} />
          <HeartBurst burst={burst} />
        </div>
      ) : null}

      <div className="sm:px-4">
        {/* The money, as the largest type on the card; it opens the post. What it is for comes
            first, then how far it got and on what terms, and only then the social actions. */}
        <Link href={href} className="mt-4 block rounded-lg" aria-label={t.feed.openPost(maskIfStreamer(post.title))}>
          <FundingFigure post={post} size="md" />
          {post.kind === "auction" ? (
            <AuctionBars post={post} rows={2} phoneRows={2} />
          ) : (
            <Progress
              className="mt-3"
              percent={percentOf(post.raisedAmount, post.goalAmount)}
              tone={focused ? "gradient" : "muted"}
              label={t.post.funded}
            />
          )}
        </Link>
        <Terms post={post} />

        <div className="@container -ml-2.5 mt-1 flex items-center gap-0.5">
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

        {media ? <Caption post={post} lines={2} withHandle /> : null}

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

/**
 * The terms of a post in one line of small print under its money: what protects the
 * supporters (a bond, all-or-nothing, a verifiable wheel), how many there are, and the time
 * left, which is a property of the money more than of the author.
 */
function Terms({ post }: { post: PostDto }) {
  const t = useT();
  const bond = BigInt(post.bondAmount || "0");
  const term =
    post.kind === "promise" && bond > 0n
      ? { icon: <Lock className="size-3.5 shrink-0 text-kind-promise" aria-hidden />, label: t.feed.bond(formatUsd(bond, { compact: true })) }
      : post.kind === "ask" && post.fundingMode === "allOrNothing"
        ? { icon: <ShieldCheck className="size-3.5 shrink-0 text-kind-ask" aria-hidden />, label: t.create.allOrNothing }
        : post.kind === "auction" && post.auction
          ? { icon: <Disc3 className="size-3.5 shrink-0 text-kind-auction" aria-hidden />, label: t.auction.modes[post.auction.mode].name }
          : null;
  return (
    <div className="mt-2.5 flex items-start gap-3 text-[13px] text-muted">
      <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        {term ? (
          <span className="inline-flex min-w-0 items-center gap-1.5 text-ink/85">
            {term.icon}
            <span className="truncate">{term.label}</span>
          </span>
        ) : null}
        <span className="nums whitespace-nowrap">{t.feed.backers(post.supporterCount, formatCount(post.supporterCount))}</span>
      </span>
      <span className="eyebrow ml-auto flex shrink-0 items-center gap-1.5 pt-px text-faint">
        <Clock className="size-3.5" aria-hidden />
        <span className="sr-only">{t.feed.closesIn}</span>
        <Countdown to={post.deadlineTs} />
      </span>
    </div>
  );
}

/** The description: a few lines, and "more" to read the rest in place. */
function Caption({ post, lines, withHandle }: { post: PostDto; lines: 2 | 4; withHandle: boolean }) {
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
          !expanded && (lines === 2 ? "line-clamp-2" : "line-clamp-4"),
        )}
      >
        {withHandle ? <span className="font-medium text-ink">{handleOf(post.author)} </span> : null}
        <Highlight text={text} />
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
 * The picture of a card, fitted whole into its frame: whatever does not fill the frame shows a
 * blurred, dimmed copy of the same picture, so a portrait photo or a screenshot is never cut.
 * Pictures load lazily; a video gets its source only when the card comes near the screen, and
 * plays only while its card is the one in focus. A picture that fails falls back to the glow
 * of the post's kind.
 */
function FeedMedia({ post, focused }: { post: PostDto; focused: boolean }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const first = post.content?.media[0];
  const media = first && first.url !== failedUrl ? first : undefined;

  if (media?.kind === "image") {
    return (
      <>
        <img
          src={media.url}
          alt=""
          aria-hidden
          loading="lazy"
          decoding="async"
          draggable={false}
          className="absolute inset-0 size-full scale-110 object-cover opacity-45 blur-2xl"
        />
        <img
          src={media.url}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          sizes="(min-width: 640px) 560px, 100vw"
          onError={() => setFailedUrl(media.url)}
          className="absolute inset-0 size-full object-contain"
        />
      </>
    );
  }
  if (media?.kind === "video") {
    return <FeedVideo src={media.url} active={focused} onError={() => setFailedUrl(media.url)} />;
  }
  return <PostBackdrop post={post} />;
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
        className="absolute inset-0 size-full bg-black object-contain"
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
