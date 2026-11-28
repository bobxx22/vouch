"use client";

import { clsx } from "clsx";
import {
  ArrowDownUp,
  ArrowLeft,
  ArrowRight,
  GalleryHorizontalEnd,
  Grid2x2,
  Rows3,
  RotateCcw,
  Search,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ContributeSheet } from "@/components/post/contribute-sheet";
import { PostTile } from "@/components/post/post-tile";
import { ShareSheet } from "@/components/profile/share-sheet";
import { StoryTray } from "@/components/stories/story-tray";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Countdown, EmptyState, Skeleton } from "@/components/ui/misc";
import { Segmented } from "@/components/ui/segmented";
import { SelectMenu } from "@/components/ui/select-menu";
import { TitleTab } from "@/components/ui/title-tabs";
import { SafeText, AppLink as Link, useAppNavigate } from "@/components/ui/sensitive";
import { formatCount, handleOf, nameOf } from "@/lib/client/format";
import { useEnsureSession, useSession } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import { type FeedParams, moneyRule, useFeedPages } from "@/lib/client/posts";
import { setPref, usePrefs } from "@/lib/client/prefs";
import { useStreamer } from "@/lib/client/streamer";
import { normalizeSearch, SEARCH_MAX_CHARS } from "@/lib/shared/search";
import type { PostDto } from "@/lib/shared/types";

import { FeedCardSkeleton, FeedList, NextPage } from "./feed-list";
import { useFeedPosition } from "./position";
import { PeopleResults, SearchField, SearchQueryProvider } from "./search";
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

type Kind = (typeof KINDS)[number]["value"];
type Sort = (typeof SORTS)[number]["value"];
type Tab = "explore" | "following";
type Scope = "posts" | "people";
type Filters = { tab?: Tab; kind?: Kind; sort?: Sort; q?: string; scope?: Scope };

/** How long typing pauses before the search runs (and the address changes). */
const SEARCH_DEBOUNCE_MS = 300;

const GRID = "grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 xl:grid-cols-4";

/**
 * The filters and the search live in the address (`?tab=following&kind=ask&sort=ending`,
 * `?q=dog&scope=people`), so a reload, a shared link and the way back from a post all land on
 * the same feed. Defaults are left out. The address is replaced, not pushed: choosing a filter
 * or typing is not a step the back button should walk through.
 */
function useFeedFilters() {
  const search = useSearchParams();
  const tab: Tab = search.get("tab") === "following" ? "following" : "explore";
  const kindParam = search.get("kind") ?? "";
  const kind: Kind = KINDS.some((option) => option.value === kindParam) ? (kindParam as Kind) : "";
  const sortParam = search.get("sort") ?? "";
  const sort: Sort = SORTS.some((option) => option.value === sortParam) ? (sortParam as Sort) : "new";
  // Streamer mode: what is searched for stays out of the address bar (it could be a name).
  const streamer = useStreamer();
  const [local, setLocal] = useState<{ q: string; scope: Scope }>({ q: "", scope: "posts" });
  const streamerNow = useRef(streamer);
  useEffect(() => {
    streamerNow.current = streamer;
  });
  const q = streamer ? local.q : (search.get("q") ?? "").slice(0, SEARCH_MAX_CHARS);
  const scope: Scope = streamer
    ? local.scope
    : search.get("scope") === "people"
      ? "people"
      : "posts";

  const update = useCallback((changes: Filters) => {
    if (streamerNow.current && (changes.q !== undefined || changes.scope !== undefined)) {
      setLocal((current) => ({ q: changes.q ?? current.q, scope: changes.scope ?? current.scope }));
      changes = { ...changes, q: undefined, scope: undefined };
    }
    const next = new URLSearchParams(window.location.search);
    const defaults = { tab: "explore", kind: "", sort: "new", q: "", scope: "posts" } as const;
    for (const [name, value] of Object.entries(changes)) {
      if (value === undefined) continue;
      if (value === defaults[name as keyof typeof defaults]) next.delete(name);
      else next.set(name, value);
    }
    const query = next.toString();
    window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname);
  }, []);

  return { tab, kind, sort, q, scope, update };
}

export function Feed() {
  const navigate = useAppNavigate();
  const session = useSession();
  const ensureSession = useEnsureSession();
  const t = useT();
  const view = usePrefs().feedView;
  const { tab, kind, sort, q, scope, update } = useFeedFilters();

  // What is typed shows at once; the search (and the address) follows after a short pause.
  const [draft, setDraft] = useState(q);
  const [searchOpen, setSearchOpen] = useState(Boolean(q));
  const [lastQ, setLastQ] = useState(q);
  if (q !== lastQ) {
    // The address changed from outside (the back button): the field follows it.
    setLastQ(q);
    if (draft.trim() !== q) setDraft(q);
  }
  const searching = normalizeSearch(q).length > 0;
  const peopleScope = searching && scope === "people";
  const phoneSearch = useRef<HTMLInputElement>(null);

  const params = useMemo<FeedParams>(
    // A search looks through every open post, whatever the scope tab said before it.
    () => (searching ? { tab: "explore", kind, sort, q } : { tab, kind, sort }),
    [searching, tab, kind, sort, q],
  );
  const needsSignIn = !searching && tab === "following" && !session.wallet;
  const feed = useFeedPages(params, session.wallet, !needsSignIn && !peopleScope);
  const posts = feed.posts;
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = feed;

  // One request at a time: an observer and a button may both ask for the next page.
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  // Posts the viewer already swiped away in this session, so a refetch does not bring them back.
  const [seen, setSeen] = useState<string[]>([]);
  const [supporting, setSupporting] = useState<PostDto | null>(null);
  const [sharing, setSharing] = useState<PostDto | null>(null);
  const deck = useRef<DeckHandle>(null);

  const remaining = useMemo(() => posts.filter((post) => !seen.includes(post.address)), [posts, seen]);
  const top = remaining[0];

  // The deck asks for more posts before it runs out.
  useEffect(() => {
    if (view === "swipe" && remaining.length <= 2) loadMore();
  }, [view, remaining.length, loadMore]);

  const changeFilters = (changes: Filters) => {
    update(changes);
    setSeen([]);
  };

  useEffect(() => {
    const next = draft.trim();
    if (next === q) return;
    const timer = setTimeout(() => {
      update(next ? { q: next } : { q: "", scope: "posts" });
      setSeen([]);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draft, q, update]);

  const closeSearch = () => {
    setDraft("");
    setSearchOpen(false);
    changeFilters({ q: "", scope: "posts" });
  };

  // Arrow keys drive the deck on desktop.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (view !== "swipe" || !top || supporting) return;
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
  }, [view, top, supporting]);

  // The list and the grid come back to the card that was at the top of the screen.
  const listRef = useRef<HTMLDivElement>(null);
  const addresses = useMemo(() => posts.map((post) => post.address), [posts]);
  useFeedPosition({
    key: `${view}|${tab}|${kind}|${sort}|${q}`,
    list: listRef,
    addresses,
    ready: feed.isSuccess && view !== "swipe",
    hasNextPage: Boolean(hasNextPage),
    fetchNextPage: loadMore,
  });

  // The same choice as "Feed layout" in Settings, kept within reach where it applies.
  const views = [
    { value: "list", label: t.feed.layoutList, icon: <Rows3 className="size-4" aria-hidden /> },
    {
      value: "swipe",
      label: t.feed.layoutSwipe,
      icon: <GalleryHorizontalEnd className="size-4" aria-hidden />,
    },
    { value: "grid", label: t.feed.layoutGrid, icon: <Grid2x2 className="size-4" aria-hidden /> },
  ] as const;
  const currentView = views.find((option) => option.value === view) ?? views[0];

  const sortMenu = (
    <SelectMenu
      label={t.feed.sort}
      name="sort"
      value={sort}
      options={SORTS.map((option) => ({ value: option.value, label: t.feed[option.label] }))}
      onChange={(value) => changeFilters({ sort: value })}
      icon={<ArrowDownUp className="size-3.5 shrink-0" aria-hidden />}
      compactOnPhones
    />
  );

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
        <Link href="/create" className="rounded-full">
          <Button tabIndex={-1}>{t.common.createPost}</Button>
        </Link>
      }
    >
      {t.feed.emptyBody}
    </EmptyState>
  );
  const noMatches = (
    <EmptyState title={t.feed.noPostsTitle(q.trim())}>{t.feed.noPostsBody}</EmptyState>
  );
  const loading = feed.isLoading;
  const empty = feed.isSuccess && posts.length === 0;
  const emptyState = searching ? noMatches : nothingYet;
  // The first page did not come: say so, instead of an empty feed that looks finished.
  const failed = feed.isError && posts.length === 0;
  const failedState = (
    <EmptyState
      title={t.feed.loadErrorTitle}
      action={
        <Button variant="secondary" icon={<RotateCcw className="size-4" aria-hidden />} onClick={() => void feed.refetch()}>
          {t.feed.retry}
        </Button>
      }
    >
      {t.common.networkDown}
    </EmptyState>
  );

  return (
    // On phones the deck is sized so that stories, filters, the card and its two buttons fit
    // on one screen: the viewport minus everything else on the page (`--feed-chrome`), which
    // is taller when the story row is showing.
    <div className="[--feed-chrome:21rem] has-[[data-story-tray]]:[--feed-chrome:27.5rem]">
      <StoryTray />

      {/* The scope reads as the page title: the chosen one in the title weight, the other light.
          While searching, the title is the kind of result: posts or people. */}
      <div className="mt-4 flex items-center justify-between gap-3 lg:mt-6">
        {searching ? (
          <div className="flex items-baseline gap-4 min-[360px]:gap-5" role="tablist" aria-label={t.feed.scopes}>
            {(["posts", "people"] as const).map((value) => (
              <TitleTab
                key={value}
                label={value === "posts" ? t.feed.scopePosts : t.feed.scopePeople}
                selected={scope === value}
                onSelect={() => changeFilters({ scope: value })}
                className="text-lg min-[360px]:text-xl min-[390px]:text-[22px] lg:text-[28px]"
              />
            ))}
          </div>
        ) : (
          <div className="flex items-baseline gap-4 min-[360px]:gap-5" role="tablist" aria-label={t.feed.tabs}>
            {(["explore", "following"] as const).map((value) => (
              <TitleTab
                key={value}
                label={value === "explore" ? t.feed.explore : t.feed.following}
                selected={tab === value}
                onSelect={() => changeFilters({ tab: value })}
                // Sized so that the scope and the three controls share a 320px screen.
                className="text-lg min-[360px]:text-xl min-[390px]:text-[22px] lg:text-[28px]"
              />
            ))}
          </div>
        )}
        {/* Phones: search, the order and the view as three small controls. */}
        <div className="flex shrink-0 items-center gap-1.5 min-[360px]:gap-2 lg:hidden">
          {searchOpen ? null : (
            <button
              type="button"
              aria-label={t.feed.openSearch}
              onClick={() => setSearchOpen(true)}
              className="pressable flex size-[38px] items-center justify-center rounded-[10px] border border-line text-muted transition-colors duration-200 hover:border-line-strong hover:text-ink"
            >
              <Search className="size-4" aria-hidden />
            </button>
          )}
          {peopleScope ? null : sortMenu}
          {peopleScope ? null : (
          <SelectMenu
            label={t.feed.layout}
            name="view"
            value={view}
            options={views.map((option) => ({ value: option.value, label: option.label }))}
            onChange={(value) => setPref("feedView", value)}
            icon={currentView.icon}
            iconOnly
            compactOnPhones
          />
          )}
        </div>
      </div>

      {/* Phones: the search field opens under the title. */}
      {searchOpen ? (
        <div className="mt-3 flex items-center gap-3 lg:hidden">
          <SearchField
            value={draft}
            onChange={setDraft}
            inputRef={phoneSearch}
            placeholder={t.feed.searchPlaceholder}
            className="flex-1"
            autoFocus={!q}
          />
          <button
            type="button"
            onClick={closeSearch}
            aria-label={t.feed.closeSearch}
            className="pressable shrink-0 rounded-sm text-[14px] font-medium text-muted hover:text-ink"
          >
            {t.common.cancel}
          </button>
        </div>
      ) : null}

      {/* Kinds are underlined tabs on a hairline; the chosen one is marked in green, the colour of state. */}
      <div
        className={clsx(
          "mt-3 flex items-end justify-between gap-4 border-b border-line lg:mt-5",
          // People have no kinds: on phones the row has nothing left to show.
          peopleScope && "max-lg:hidden",
        )}
      >
        <div
          role="group"
          aria-label={t.feed.kind}
          className={clsx("flex min-w-0 gap-4 min-[360px]:gap-5 lg:gap-7", peopleScope && "invisible")}
        >
          {KINDS.map((option) => {
            const selected = kind === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={selected}
                onClick={() => changeFilters({ kind: option.value })}
                className={clsx(
                  "relative -mb-px shrink-0 rounded-t-sm border-b-2 pt-1 pb-2.5 text-[14px] font-medium whitespace-nowrap transition-colors duration-200 lg:pb-3",
                  "after:absolute after:-inset-x-2 after:-top-1.5 after:bottom-0 after:content-['']",
                  selected ? "border-green text-ink" : "border-transparent text-muted hover:text-ink",
                )}
              >
                {t.feed[option.label]}
              </button>
            );
          })}
        </div>
        {/* Wide screens: search, the order and the view close the row of kinds. */}
        <div className="mb-2 hidden shrink-0 items-center gap-2 lg:flex">
          <SearchField
            value={draft}
            onChange={setDraft}
            placeholder={t.feed.searchPlaceholder}
            className="w-56 xl:w-64"
          />
          {peopleScope ? null : sortMenu}
          {peopleScope ? null : (
            <Segmented
              compact
              label={t.feed.layout}
              value={view}
              options={views}
              onChange={(value) => setPref("feedView", value)}
            />
          )}
        </div>
      </div>

      <SearchQueryProvider query={searching ? q : ""}>
      {peopleScope ? (
        <section aria-label={t.feed.scopePeople} className="mt-4 lg:mt-6">
          <PeopleResults query={q} />
        </section>
      ) : null}

      {peopleScope ? null : view === "list" ? (
        <section aria-label={t.feed.posts} className="mt-2 lg:mt-6" ref={listRef}>
          {needsSignIn ? (
            <div className="mt-4">{signInPrompt}</div>
          ) : loading ? (
            <div className="mx-auto flex max-w-[520px] flex-col sm:gap-6">
              <FeedCardSkeleton />
              <FeedCardSkeleton />
            </div>
          ) : failed ? (
            <div className="mt-4">{failedState}</div>
          ) : empty ? (
            <div className="mt-4">{emptyState}</div>
          ) : (
            <FeedList
              posts={posts}
              hasNextPage={Boolean(hasNextPage)}
              fetchingNextPage={isFetchingNextPage}
              nextPageFailed={feed.isFetchNextPageError}
              fetchNextPage={loadMore}
              onSupport={setSupporting}
              onShare={setSharing}
            />
          )}
        </section>
      ) : view === "grid" ? (
        <section aria-label={t.feed.posts} className="mt-4 lg:mt-6" ref={listRef}>
          {needsSignIn ? (
            signInPrompt
          ) : loading ? (
            <div className={GRID}>
              {Array.from({ length: 6 }, (_, index) => (
                <Skeleton key={index} className="aspect-[10/13] sm:aspect-[4/5]" />
              ))}
            </div>
          ) : failed ? (
            failedState
          ) : empty ? (
            emptyState
          ) : (
            <>
              <ul className={GRID}>
                {posts.map((post) => (
                  <li key={post.address} data-post={post.address}>
                    <PostTile post={post} inFeed />
                  </li>
                ))}
              </ul>
              <NextPage
                hasNextPage={Boolean(hasNextPage)}
                fetchingNextPage={isFetchingNextPage}
                failed={feed.isFetchNextPageError}
                fetchNextPage={loadMore}
                endLabel={t.feed.caughtUpTitle}
                retryLabel={t.feed.loadMore}
                failedLabel={t.feed.loadFailed}
                skeleton={
                  <div className={clsx(GRID, "mt-2 sm:mt-3")}>
                    <Skeleton className="aspect-[10/13] sm:aspect-[4/5]" />
                    <Skeleton className="aspect-[10/13] sm:aspect-[4/5]" />
                  </div>
                }
              />
            </>
          )}
        </section>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-10 lg:mt-6 lg:grid-cols-[minmax(0,430px)_minmax(0,1fr)]">
          {/* Above the details column: a card dragged to the right must pass over it, not under. */}
          <section aria-label={t.feed.posts} className="relative z-10">
            <div className="relative h-[clamp(330px,calc(100dvh-var(--feed-chrome)),620px)] lg:h-[min(64dvh,620px)] lg:min-h-[440px]">
              {needsSignIn ? (
                signInPrompt
              ) : loading ? (
                <Skeleton className="size-full rounded-2xl" />
              ) : failed ? (
                failedState
              ) : empty ? (
                emptyState
              ) : remaining.length === 0 ? (
                isFetchingNextPage || hasNextPage ? (
                  <Skeleton className="size-full rounded-2xl" />
                ) : (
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
                )
              ) : (
                <SwipeDeck
                  ref={deck}
                  posts={remaining}
                  onAdvance={() => top && setSeen((list) => [...list, top.address])}
                  onSupport={setSupporting}
                  onOpen={(post) => navigate.push(`/p/${post.address}`)}
                />
              )}
            </div>

            {/* The one loud control of the screen is "Support"; skipping is an outline next to it. */}
            {top && !loading ? (
              <div className="mt-4 flex items-center gap-2.5">
                <Button
                  variant="secondary"
                  aria-label={t.feed.skipAria}
                  icon={<ArrowLeft className="size-4" aria-hidden />}
                  onClick={() => deck.current?.dismiss(-1)}
                >
                  {t.common.skip}
                </Button>
                <Button className="min-w-0 flex-1" arrow onClick={() => setSupporting(top)}>
                  <span className="truncate">{t.common.support}</span>
                </Button>
              </div>
            ) : null}
            <p className="mt-3 hidden text-[12px] text-faint lg:block">{t.feed.keysHint}</p>
          </section>

          {top ? <FeedAside post={top} /> : null}
        </div>
      )}
      </SearchQueryProvider>

      <ContributeSheet
        post={supporting}
        open={Boolean(supporting)}
        onOpenChange={(open) => !open && setSupporting(null)}
        onDone={() => {
          if (view === "swipe") deck.current?.dismiss(1);
        }}
      />
      <ShareSheet
        open={Boolean(sharing)}
        onOpenChange={(open) => !open && setSharing(null)}
        title={t.post.shareTitle}
        path={sharing ? `/p/${sharing.address}` : "/"}
        action={sharing ? `/api/actions/contribute/${sharing.address}` : undefined}
        actionLabel={sharing?.kind === "auction" ? t.post.blinkVote : t.post.blinkBack}
      />
    </div>
  );
}

/** Details of the card in front, shown next to the deck on wide screens. */
function FeedAside({ post }: { post: PostDto }) {
  const t = useT();
  return (
    <aside className="hidden min-w-0 lg:block" aria-label={t.feed.about}>
      <Link
        href={`/u/${post.author.username ?? post.author.wallet}`}
        className="inline-flex max-w-full items-center gap-3 rounded-lg"
      >
        <Avatar author={post.author} size={44} />
        <span className="min-w-0">
          <span className="block truncate text-[16px] font-medium">{nameOf(post.author)}</span>
          <span className="block truncate text-[13px] text-muted">{handleOf(post.author)}</span>
        </span>
      </Link>

      <h2 className="display mt-7 text-[40px] text-balance wrap-anywhere">
        <SafeText text={post.title} />
      </h2>
      {post.content?.description ? (
        <p className="mt-4 line-clamp-6 max-w-[60ch] text-[16px] leading-relaxed wrap-anywhere whitespace-pre-line text-muted">
          <SafeText text={post.content.description} />
        </p>
      ) : null}

      {/* Facts in one hairline grid: labels whisper, values speak. */}
      <dl className="cells mt-7 grid-cols-3 border-y border-line">
        <div className="py-4 pr-4">
          <dt className="eyebrow text-faint">{t.feed.kind}</dt>
          <dd className="mt-2 text-[17px] font-medium">{t.post.kinds[post.kind]}</dd>
        </div>
        <div className="px-4 py-4">
          <dt className="eyebrow text-faint">{t.feed.closesIn}</dt>
          <dd className="mt-2 text-[17px] font-medium">
            <Countdown to={post.deadlineTs} />
          </dd>
        </div>
        <div className="py-4 pl-4">
          <dt className="eyebrow text-faint">{t.feed.supporters}</dt>
          <dd className="nums mt-2 text-[17px] font-medium">{formatCount(post.supporterCount)}</dd>
        </div>
      </dl>

      <div className="mt-7 max-w-[60ch]">
        <p className="eyebrow flex items-center gap-2 text-faint">
          <span className="size-1.5 rounded-full bg-green" aria-hidden />
          {t.common.theMoney}
        </p>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">{moneyRule(t, post)}</p>
      </div>

      <Link
        href={`/p/${post.address}`}
        className="mt-7 inline-flex items-center gap-1.5 rounded-sm text-[15px] font-medium text-ink underline decoration-line-strong underline-offset-[6px] transition-colors duration-200 hover:decoration-white"
      >
        {t.feed.openFull}
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    </aside>
  );
}
