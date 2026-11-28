"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ExternalLink, X } from "lucide-react";
import { type ReactNode, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Countdown, ExplorerLink } from "@/components/ui/misc";
import { Progress } from "@/components/ui/progress";
import { AppLink as Link, SafeText } from "@/components/ui/sensitive";
import { api } from "@/lib/client/api";
import { describeError } from "@/lib/client/errors";
import { formatUsd, handleOf, nameOf, percentOf, timeAgo } from "@/lib/client/format";
import { useEnsureSession, useMe, useSession, useWallet } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import { useStreamer } from "@/lib/client/streamer";

/** Where the code lives. */
const REPOSITORY_URL = "https://github.com/bobxx22/vouch";

/**
 * The right column of the feed on wide screens: finishing one's profile, money moving on-chain
 * right now, posts about to close, and people worth following. Every block shows real data and
 * a block with nothing to show is not drawn.
 */
export function FeedSidebar() {
  const t = useT();
  return (
    <aside
      aria-label={t.sidebar.aria}
      className="no-scrollbar sticky top-[4.75rem] mt-14 hidden max-h-[calc(100dvh-6rem)] flex-col gap-8 self-start overflow-y-auto pb-4 xl:flex"
    >
      <CompleteProfile />
      <LiveOnChain />
      <EndingSoon />
      <WhoToFollow />
      <SidebarLinks />
    </aside>
  );
}

function Block({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="flex items-center justify-between gap-2 border-b border-line pb-2.5">
        <h2 className="eyebrow text-faint">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Complete your profile
// ---------------------------------------------------------------------------

const DISMISS_KEY = "vouch.profile-checklist-dismissed";
const dismissListeners = new Set<() => void>();

function readDismissed(): string {
  try {
    return window.localStorage.getItem(DISMISS_KEY) ?? "";
  } catch {
    return "";
  }
}

function useDismissed(): [string, (wallet: string) => void] {
  const value = useSyncExternalStore(
    (listener) => {
      dismissListeners.add(listener);
      return () => dismissListeners.delete(listener);
    },
    readDismissed,
    () => "",
  );
  const dismiss = (wallet: string) => {
    try {
      window.localStorage.setItem(DISMISS_KEY, wallet);
    } catch {
      // Without storage it is closed until the page reloads.
    }
    dismissListeners.forEach((listener) => listener());
  };
  return [value, dismiss];
}

function CompleteProfile() {
  const t = useT();
  const s = t.sidebar;
  const me = useMe();
  const [dismissed, dismiss] = useDismissed();
  const profile = me.data?.profile;
  if (!me.data?.wallet || !profile || dismissed === me.data.wallet) return null;

  const profileHref = profile.username ? `/u/${profile.username}` : "/u/me";
  const items = [
    { id: "username", done: profile.onChain, href: "/u/me", label: s.items.username },
    { id: "avatar", done: Boolean(profile.avatarUrl), href: "/settings/account#profile", label: s.items.avatar },
    { id: "bio", done: Boolean(profile.bio), href: "/settings/account#profile", label: s.items.bio },
    { id: "links", done: profile.links.length > 0, href: "/settings/account#profile", label: s.items.links },
    { id: "story", done: (me.data.storiesPosted ?? 0) > 0, href: profileHref, label: s.items.story },
  ];
  const done = items.filter((item) => item.done).length;
  if (done === items.length) return null;

  return (
    <Block
      title={s.profileTitle}
      action={
        <button
          type="button"
          onClick={() => dismiss(me.data!.wallet!)}
          aria-label={s.dismiss}
          className="pressable -mr-1 flex size-7 items-center justify-center rounded-md text-faint hover:bg-white/6 hover:text-ink"
        >
          <X className="size-4" aria-hidden />
        </button>
      }
    >
      <div className="flex items-center gap-3 pt-3">
        <Progress className="flex-1" percent={(done / items.length) * 100} tone="muted" label={s.profileTitle} />
        <span className="nums text-[12px] text-muted">{s.progress(done, items.length)}</span>
      </div>
      <ul className="mt-2">
        {items.map((item) => (
          <li key={item.id}>
            {item.done ? (
              <span className="flex items-center gap-2.5 py-1.5 text-[14px] text-faint line-through decoration-white/20">
                <Check className="size-4 shrink-0 text-green" aria-hidden />
                {item.label}
              </span>
            ) : (
              <Link
                href={item.href}
                className="flex items-center gap-2.5 rounded-md py-1.5 text-[14px] font-medium text-ink hover:underline"
              >
                <span className="size-4 shrink-0 rounded-full border border-line-strong" aria-hidden />
                {item.label}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </Block>
  );
}

// ---------------------------------------------------------------------------
// Live on-chain
// ---------------------------------------------------------------------------

function LiveOnChain() {
  const t = useT();
  const s = t.sidebar;
  const streamer = useStreamer();
  const live = useQuery({
    queryKey: ["live"],
    queryFn: async () => (await api.live()).events,
    refetchInterval: 20_000,
    staleTime: 10_000,
  });
  const events = (live.data ?? []).slice(0, 5);
  if (events.length === 0) return null;
  return (
    <Block
      title={s.liveTitle}
      action={<span className="size-1.5 animate-pulse rounded-full bg-green motion-reduce:animate-none" aria-hidden />}
    >
      <ul>
        {events.map((event) => (
          <li key={`${event.signature}:${event.kind}`} className="flex gap-3 border-b border-line py-3 last:border-b-0">
            <Avatar author={event.supporter} size={28} />
            <div className="min-w-0 flex-1 text-[13px] leading-snug">
              <p className="text-ink/90 wrap-anywhere">
                {event.kind === "contribution" && event.post ? (
                  <>
                    {s.backed(handleOf(event.supporter))}{" "}
                    <Link href={`/p/${event.post}`} className="font-medium text-ink hover:underline">
                      {event.postTitle ? <SafeText text={event.postTitle} /> : s.aPost}
                    </Link>
                  </>
                ) : (
                  s.tipped(handleOf(event.supporter), handleOf(event.creator))
                )}
              </p>
              <p className="mt-1 flex items-center gap-2 text-[12px] text-muted">
                <span className="stat text-[13px] text-green">{formatUsd(event.amount)}</span>
                {event.blockTime ? <span>{timeAgo(event.blockTime)}</span> : null}
                {streamer ? null : (
                  <ExplorerLink value={event.signature} kind="tx" className="text-[12px]">
                    <span className="sr-only">{t.activity.viewTx}</span>
                  </ExplorerLink>
                )}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </Block>
  );
}

// ---------------------------------------------------------------------------
// Ending soon
// ---------------------------------------------------------------------------

function EndingSoon() {
  const t = useT();
  const ending = useQuery({
    queryKey: ["feed", "ending-soon"],
    queryFn: async () => (await api.feed({ sort: "ending", limit: 3 })).posts,
    refetchInterval: 60_000,
  });
  const posts = ending.data ?? [];
  if (posts.length === 0) return null;
  return (
    <Block title={t.sidebar.endingTitle}>
      <ul>
        {posts.map((post) => (
          <li key={post.address} className="border-b border-line py-3 last:border-b-0">
            <Link href={`/p/${post.address}`} className="block rounded-md">
              <span className="line-clamp-2 text-[14px] leading-snug font-medium hover:underline">
                <SafeText text={post.title} />
              </span>
              <span className="mt-1.5 flex items-center gap-2 text-[12px] text-muted">
                <Countdown to={post.deadlineTs} className="text-ink" />
                <span>·</span>
                <span>{handleOf(post.author)}</span>
              </span>
              {post.kind === "auction" ? null : (
                <span className="mt-2 flex items-center gap-2">
                  <Progress
                    className="flex-1"
                    percent={percentOf(post.raisedAmount, post.goalAmount)}
                    tone="muted"
                    label={t.post.funded}
                  />
                  <span className="nums text-[12px] text-muted">
                    {Math.floor(percentOf(post.raisedAmount, post.goalAmount))}%
                  </span>
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </Block>
  );
}

// ---------------------------------------------------------------------------
// Who to follow
// ---------------------------------------------------------------------------

function WhoToFollow() {
  const t = useT();
  const s = t.sidebar;
  const { address } = useWallet();
  const session = useSession();
  const ensureSession = useEnsureSession();
  const queryClient = useQueryClient();
  const [followed, setFollowed] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const people = useQuery({
    queryKey: ["people", "suggested", session.wallet],
    queryFn: async () => (await api.suggestedPeople()).people,
    staleTime: 60_000,
  });
  const list = (people.data ?? []).filter((person) => person.wallet !== address);
  if (list.length === 0) return null;

  const follow = async (wallet: string) => {
    setBusy(wallet);
    try {
      if (!(await ensureSession())) return;
      await api.follow(wallet, true);
      setFollowed((current) => [...current, wallet]);
      for (const key of ["profile", "me", "feed", "story-tray"]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    } catch (error) {
      toast.error(t.profile.followFailed, { description: describeError(error) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Block title={s.followTitle}>
      <ul>
        {list.map((person) => {
          const done = followed.includes(person.wallet);
          return (
            <li key={person.wallet} className="flex items-center gap-3 border-b border-line py-3 last:border-b-0">
              <Link href={`/u/${person.username ?? person.wallet}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg">
                <Avatar author={person} size={36} />
                <span className="min-w-0">
                  <span className="block truncate text-[14px] font-medium">{nameOf(person)}</span>
                  <span className="block truncate text-[12px] text-muted">
                    {s.suggestionMeta(formatUsd(person.totalReceived, { compact: true }), person.trackRecord)}
                  </span>
                </span>
              </Link>
              <Button
                size="sm"
                variant="secondary"
                className="!h-8 !px-3"
                loading={busy === person.wallet}
                disabled={done || busy !== null}
                onClick={() => void follow(person.wallet)}
              >
                {done ? t.profile.following : t.profile.follow}
              </Button>
            </li>
          );
        })}
      </ul>
    </Block>
  );
}

// ---------------------------------------------------------------------------
// Links
// ---------------------------------------------------------------------------

function SidebarLinks() {
  const t = useT();
  const s = t.sidebar.links;
  const link = "rounded-sm hover:text-ink hover:underline";
  return (
    <nav aria-label={t.sidebar.linksAria} className="flex flex-wrap gap-x-3 gap-y-1.5 text-[12px] text-faint">
      <Link href="/settings/help#about" className={link}>
        {s.about}
      </Link>
      <Link href="/settings/help#faq" className={link}>
        {s.faq}
      </Link>
      <Link href="/settings/help#terms" className={link}>
        {s.terms}
      </Link>
      <Link href="/settings/help#privacy-policy" className={link}>
        {s.privacy}
      </Link>
      <a href={REPOSITORY_URL} target="_blank" rel="noopener noreferrer" className={`${link} inline-flex items-center gap-1`}>
        {s.github}
        <ExternalLink className="size-3" aria-hidden />
      </a>
      <a href="https://solana.com" target="_blank" rel="noopener noreferrer" className={link}>
        {s.solana}
      </a>
    </nav>
  );
}
