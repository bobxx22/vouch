"use client";

import { ArrowLeft, ArrowRight, GalleryHorizontalEnd, Grid2x2, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { ContributeSheet } from "@/components/post/contribute-sheet";
import { PostTile } from "@/components/post/post-tile";
import { StoryTray } from "@/components/stories/story-tray";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Countdown, EmptyState, Skeleton } from "@/components/ui/misc";
import { Segmented } from "@/components/ui/segmented";
import { formatCount, handleOf, nameOf } from "@/lib/client/format";
import { useEnsureSession, useSession } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import { moneyRule, useFeed } from "@/lib/client/posts";
import { setPref, usePrefs } from "@/lib/client/prefs";
import type { PostDto } from "@/lib/shared/types";

import { type DeckHandle, SwipeDeck } from "./swipe-deck";

const KINDS = [
  { value: "", label: "everything" },
  { value: "ask", label: "asks" },
  { value: "promise", label: "promises" },
  { value: "auction", label: "auctions" },
] as const;

const SORTS = [
  { value: "new", label: "newest" },
  { value: "ending", label: "endingSoon" },
  { value: "funded", label: "almostFunded" },
] as const;

const GRID = "grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4";

export function Feed() {
  const router = useRouter();
  const session = useSession();
  const ensureSession = useEnsureSession();

  const t = useT();
  const layout = usePrefs().feed;
  const [tab, setTab] = useState<"explore" | "following">("explore");
  const [kind, setKind] = useState<string>("");
  const [sort, setSort] = useState<string>("new");
  const feed = useFeed({ tab, kind, sort });

  // Posts the viewer already swiped away in this session, so a refetch does not bring them back.
  const [seen, setSeen] = useState<string[]>([]);
  const [supporting, setSupporting] = useState<PostDto | null>(null);
  const deck = useRef<DeckHandle>(null);

  const remaining = useMemo(
    () => (feed.data ?? []).filter((post) => !seen.includes(post.address)),
    [feed.data, seen],
  );
  const top = remaining[0];

  const resetFilters = (apply: () => void) => {
    apply();
    setSeen([]);
  };

  // Arrow keys drive the deck on desktop.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (layout !== "swipe" || !top || supporting) return;
      // A story player, a sheet or the wallet panel is open on top of the feed: the keys
      // belong to it, not to the deck underneath.
      if (document.querySelector('[role="dialog"]:not([data-state="closed"])')) return;
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.key === "ArrowLeft") deck.current?.dismiss(-1);
      if (event.key === "ArrowRight") setSupporting(top);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [layout, top, supporting]);

  // The same choice as "Feed layout" in Settings, kept within reach where it applies.
  const layouts = [
    {
      value: "swipe",
      label: t.feed.layoutSwipe,
      icon: <GalleryHorizontalEnd className="size-4" aria-hidden />,
    },
    {
      value: "grid",
      label: t.feed.layoutGrid,
      icon: <Grid2x2 className="size-4" aria-hidden />,
    },
  ] as const;

  const signInPrompt = (
    <EmptyState
      title={t.feed.followTitle}
      action={<Button onClick={() => void ensureSession()}>{t.common.signIn}</Button>}
    >
      {t.feed.followBody}
    </EmptyState>
  );
  const nothingYet = (
    <EmptyState
      title={t.feed.emptyTitle}
      action={
        <Link href="/create">
          <Button>{t.common.createPost}</Button>
        </Link>
      }
    >
      {t.feed.emptyBody}
    </EmptyState>
  );
  const needsSignIn = tab === "following" && !session.wallet;

  return (
    // On phones the deck is sized so that stories, filters, the card and its two buttons fit
    // on one screen: the viewport minus everything else on the page (`--feed-chrome`), which
    // is taller when the story row is showing.
    <div className="[--feed-chrome:21.5rem] has-[[data-story-tray]]:[--feed-chrome:27.75rem]">
      <StoryTray />

      <div className="mt-3 flex items-end justify-between gap-3 lg:mt-4">
        {/* Tighter and a size smaller below 360px, where the two tabs and the layout switch
            share 288px. */}
        <div className="flex gap-3 min-[360px]:gap-6" role="tablist" aria-label={t.feed.tabs}>
          {(["explore", "following"] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              onClick={() => resetFilters(() => setTab(value))}
              className={
                tab === value
                  ? "display relative border-b-2 border-white pb-1.5 text-lg text-ink outline-none min-[360px]:text-xl after:absolute after:inset-x-0 after:-inset-y-2 after:content-[''] focus-visible:border-purple lg:text-2xl"
                  : "display relative border-b-2 border-transparent pb-1.5 text-lg text-faint outline-none min-[360px]:text-xl after:absolute after:inset-x-0 after:-inset-y-2 after:content-[''] hover:text-muted focus-visible:border-purple focus-visible:text-ink lg:text-2xl"
              }
            >
              {value === "explore" ? t.feed.explore : t.feed.following}
            </button>
          ))}
        </div>
        <Segmented
          compact
          label={t.feed.layout}
          value={layout}
          options={layouts}
          onChange={(value) => setPref("feed", value)}
        />
      </div>

      <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:mt-4 lg:px-0">
        {KINDS.map((option) => (
          <Chip
            key={option.value}
            selected={kind === option.value}
            onClick={() => resetFilters(() => setKind(option.value))}
          >
            {t.feed[option.label]}
          </Chip>
        ))}
        <span className="mx-1 w-px shrink-0 self-stretch bg-line" aria-hidden />
        {SORTS.map((option) => (
          <Chip
            key={option.value}
            selected={sort === option.value}
            onClick={() => resetFilters(() => setSort(option.value))}
          >
            {t.feed[option.label]}
          </Chip>
        ))}
      </div>

      {layout === "grid" ? (
        <section aria-label={t.feed.posts} className="mt-4 lg:mt-5">
          {feed.isLoading ? (
            <div className={GRID}>
              {Array.from({ length: 6 }, (_, index) => (
                <Skeleton key={index} className="aspect-[4/5]" />
              ))}
            </div>
          ) : needsSignIn ? (
            signInPrompt
          ) : (feed.data?.length ?? 0) === 0 ? (
            nothingYet
          ) : (
            <ul className={GRID}>
              {feed.data!.map((post) => (
                <li key={post.address}>
                  <PostTile post={post} inFeed />
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-8 lg:mt-5 lg:grid-cols-[minmax(0,430px)_minmax(0,1fr)]">
          {/* Above the details column: a card dragged to the right must pass over it, not under. */}
          <section aria-label={t.feed.posts} className="relative z-10">
            <div className="relative h-[clamp(330px,calc(100dvh-var(--feed-chrome)),620px)] lg:h-[min(64dvh,620px)] lg:min-h-[440px]">
              {feed.isLoading ? (
                <Skeleton className="size-full" />
              ) : needsSignIn ? (
                signInPrompt
              ) : (feed.data?.length ?? 0) === 0 ? (
                nothingYet
              ) : remaining.length === 0 ? (
                <EmptyState
                  title={t.feed.caughtUpTitle}
                  action={
                    <Button
                      variant="secondary"
                      icon={<RotateCcw className="size-4" aria-hidden />}
                      onClick={() => setSeen([])}
                    >
                      {t.feed.startOver}
                    </Button>
                  }
                >
                  {t.feed.caughtUpBody}
                </EmptyState>
              ) : (
                <SwipeDeck
                  ref={deck}
                  posts={remaining}
                  onAdvance={() => top && setSeen((list) => [...list, top.address])}
                  onSupport={setSupporting}
                  onOpen={(post) => router.push(`/p/${post.address}`)}
                />
              )}
            </div>

            {top && !feed.isLoading ? (
              <div className="mt-3 flex items-center gap-3 lg:mt-4">
                <Button
                  variant="secondary"
                  aria-label={t.feed.skipAria}
                  icon={<ArrowLeft className="size-4" aria-hidden />}
                  onClick={() => deck.current?.dismiss(-1)}
                >
                  {t.common.skip}
                </Button>
                <Button className="min-w-0 flex-1" onClick={() => setSupporting(top)}>
                  <span className="truncate">{t.common.support}</span>
                  <ArrowRight className="size-4 shrink-0" aria-hidden />
                </Button>
              </div>
            ) : null}
            <p className="mt-3 hidden text-[12px] text-faint lg:block">
              {t.feed.keysHint}
            </p>
          </section>

          {top ? <FeedAside post={top} /> : null}
        </div>
      )}

      <ContributeSheet
        post={supporting}
        open={Boolean(supporting)}
        onOpenChange={(open) => !open && setSupporting(null)}
        onDone={() => deck.current?.dismiss(1)}
      />
    </div>
  );
}

/** Details of the card in front, shown next to the deck on wide screens. */
function FeedAside({ post }: { post: PostDto }) {
  const t = useT();
  return (
    <aside className="hidden min-w-0 lg:block" aria-label={t.feed.about}>
      <Link href={`/u/${post.author.username ?? post.author.wallet}`} className="flex items-center gap-3 outline-none">
        <Avatar author={post.author} size={48} />
        <span className="min-w-0">
          <span className="block truncate text-[17px] font-semibold">{nameOf(post.author)}</span>
          <span className="block truncate text-[13px] text-muted">{handleOf(post.author)}</span>
        </span>
      </Link>

      <h2 className="display mt-6 text-4xl text-balance wrap-anywhere">{post.title}</h2>
      {post.content?.description ? (
        <p className="mt-4 line-clamp-6 text-[16px] leading-relaxed wrap-anywhere whitespace-pre-line text-muted">
          {post.content.description}
        </p>
      ) : null}

      <dl className="mt-6 grid grid-cols-3 gap-px bg-line">
        <div className="bg-bg py-3 pr-3">
          <dt className="text-[12px] text-muted">{t.feed.kind}</dt>
          <dd className="mt-1 font-semibold">{t.post.kinds[post.kind]}</dd>
        </div>
        <div className="bg-bg px-3 py-3">
          <dt className="text-[12px] text-muted">{t.feed.closesIn}</dt>
          <dd className="mt-1 font-semibold">
            <Countdown to={post.deadlineTs} />
          </dd>
        </div>
        <div className="bg-bg py-3 pl-3">
          <dt className="text-[12px] text-muted">{t.feed.supporters}</dt>
          <dd className="nums mt-1 font-semibold">{formatCount(post.supporterCount)}</dd>
        </div>
      </dl>

      <div className="mt-6 border-l-2 border-green pl-4">
        <p className="text-[13px] font-semibold">{t.common.theMoney}</p>
        <p className="mt-1 text-[14px] leading-relaxed text-muted">{moneyRule(t, post)}</p>
      </div>

      <Link
        href={`/p/${post.address}`}
        className="mt-6 inline-flex items-center gap-1.5 text-[15px] font-semibold underline decoration-white/30 underline-offset-4 outline-none hover:decoration-white focus-visible:decoration-white"
      >
        {t.feed.openFull}
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    </aside>
  );
}
