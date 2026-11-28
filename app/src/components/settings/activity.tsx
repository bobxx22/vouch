"use client";

import { type QueryKey, useQuery, useQueryClient } from "@tanstack/react-query";
import { LogIn } from "lucide-react";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";

import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ExplorerLink, Skeleton } from "@/components/ui/misc";
import { AppLink as Link, SafeText } from "@/components/ui/sensitive";
import { api } from "@/lib/client/api";
import { describeError } from "@/lib/client/errors";
import { formatUsd, handleOf, nameOf, timeAgo, timeLeft } from "@/lib/client/format";
import { useEnsureSession, useNow, useSession, useWallet } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import type { ActivityDto, MoneyEntryDto } from "@/lib/shared/types";

import { SettingsGroup, SettingsHeader, SettingsNote } from "./rows";

/** Rows shown per group before "Show all". */
const PREVIEW_ROWS = 5;

/** Your activity: payments read from the chain, and the off-chain things one can remove. */
export function ActivitySettings() {
  const t = useT();
  const section = t.settingsNav.sections.activity;
  const { address, ready } = useWallet();
  const session = useSession();
  const signedIn = Boolean(address) && session.wallet === address;

  return (
    <div>
      <SettingsHeader title={section.title} description={section.description} />
      {/* The session is only known in the browser: the server and the first render agree on a placeholder. */}
      {!ready || session.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : signedIn ? (
        <Activity />
      ) : (
        <SignInFirst />
      )}
    </div>
  );
}

function SignInFirst() {
  const t = useT();
  const ensureSession = useEnsureSession();
  const [busy, setBusy] = useState(false);
  return (
    <div className="border-y border-line py-5">
      <p className="text-[15px] font-medium">{t.activity.signInTitle}</p>
      <p className="mt-1 max-w-lg text-[14px] leading-relaxed text-muted">{t.activity.signInBody}</p>
      <Button
        className="mt-4"
        size="sm"
        loading={busy}
        icon={<LogIn className="size-4" aria-hidden />}
        onClick={() => {
          setBusy(true);
          void ensureSession().finally(() => setBusy(false));
        }}
      >
        {t.common.signIn}
      </Button>
    </div>
  );
}

function Activity() {
  const t = useT();
  const { address } = useWallet();
  const activity = useQuery({
    queryKey: ["activity", address],
    queryFn: async () => (await api.activity()).activity,
    staleTime: 10_000,
  });

  return (
    <>
      <Payments />
      {activity.isLoading ? (
        <Skeleton className="mt-10 h-72 w-full" />
      ) : activity.error || !activity.data ? (
        <LoadFailed onRetry={() => void activity.refetch()} />
      ) : (
        <OffChain activity={activity.data} queryKey={["activity", address]} />
      )}
      <SettingsNote className="text-[13px]">{t.activity.offChainNote}</SettingsNote>
    </>
  );
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  return (
    <div className="py-4">
      <p className="text-[14px] text-muted">{t.activity.loadFailed}</p>
      <Button className="mt-3" size="sm" variant="secondary" onClick={onRetry}>
        {t.activity.retry}
      </Button>
    </div>
  );
}

/** A group that shows its first rows and opens up to all of them. */
function Collapsible<T>({
  items,
  empty,
  render,
}: {
  items: T[];
  empty: string;
  render: (item: T) => ReactNode;
}) {
  const t = useT();
  const [all, setAll] = useState(false);
  if (items.length === 0) return <p className="py-4 text-[14px] text-muted">{empty}</p>;
  const shown = all ? items : items.slice(0, PREVIEW_ROWS);
  return (
    <>
      <ul>{shown.map(render)}</ul>
      {items.length > PREVIEW_ROWS ? (
        <Button variant="ghost" size="sm" className="mt-2 -ml-4" onClick={() => setAll((value) => !value)}>
          {all ? t.activity.showFewer : t.activity.showAll(items.length)}
        </Button>
      ) : null}
    </>
  );
}

const ROW = "flex items-center gap-4 border-b border-line py-3.5";

// ---------------------------------------------------------------------------
// Payments (on-chain)
// ---------------------------------------------------------------------------

function Payments() {
  const t = useT();
  const { address } = useWallet();
  const history = useQuery({
    queryKey: ["money-history", address],
    queryFn: async () => (await api.moneyHistory()).entries,
    staleTime: 30_000,
  });

  return (
    <SettingsGroup title={t.activity.payments} id="payments">
      <p className="pt-4 text-[13px] leading-snug text-muted">{t.activity.paymentsHint}</p>
      {history.isLoading ? (
        <Skeleton className="mt-4 h-40 w-full" />
      ) : history.error || !history.data ? (
        <LoadFailed onRetry={() => void history.refetch()} />
      ) : (
        <Collapsible
          items={history.data}
          empty={t.activity.noPayments}
          render={(entry) => <PaymentRow key={`${entry.signature}:${entry.kind}:${entry.post}`} entry={entry} />}
        />
      )}
    </SettingsGroup>
  );
}

function PaymentRow({ entry }: { entry: MoneyEntryDto }) {
  const t = useT();
  const incoming = entry.kind === "refund" || entry.kind === "claim";
  const subject = entry.post ? (
    <Link href={`/p/${entry.post}`} className="hover:underline">
      {entry.postTitle ? <SafeText text={entry.postTitle} /> : t.activity.unknownPost}
    </Link>
  ) : entry.counterparty ? (
    <Link href={`/u/${entry.counterparty.username ?? entry.counterparty.wallet}`} className="hover:underline">
      {t.activity.tipTo(handleOf(entry.counterparty))}
    </Link>
  ) : null;

  return (
    <li className={ROW}>
      <div className="min-w-0 flex-1">
        <p className="eyebrow text-faint">{t.activity.kinds[entry.kind]}</p>
        <p className="mt-1 truncate text-[15px] font-medium">{subject}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[13px] text-muted">
          {entry.blockTime ? <span>{timeAgo(entry.blockTime)}</span> : null}
          {entry.counterparty && entry.post ? <span>{handleOf(entry.counterparty)}</span> : null}
          <ExplorerLink value={entry.signature} kind="tx" className="text-[13px]">
            {t.common.explorer}
          </ExplorerLink>
        </p>
      </div>
      <span className={incoming ? "stat shrink-0 text-xl text-green" : "stat shrink-0 text-xl"}>
        {incoming ? "+" : "−"}
        {formatUsd(entry.amount)}
      </span>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Off-chain: comments, likes, follows, stories
// ---------------------------------------------------------------------------

type Removal = { key: string; run: () => Promise<unknown>; drop: (activity: ActivityDto) => ActivityDto };

function OffChain({ activity, queryKey }: { activity: ActivityDto; queryKey: QueryKey }) {
  const t = useT();
  const now = useNow();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);

  /** Takes the row away at once, asks the server, and puts it back if the server refuses. */
  const remove = async ({ key, run, drop }: Removal) => {
    setBusy(key);
    const before = queryClient.getQueryData<ActivityDto>(queryKey);
    if (before) queryClient.setQueryData(queryKey, drop(before));
    try {
      await run();
      toast.success(t.activity.removed);
      for (const name of ["feed", "profile", "me", "stories", "story-tray", "post"]) {
        void queryClient.invalidateQueries({ queryKey: [name] });
      }
    } catch (error) {
      if (before) queryClient.setQueryData(queryKey, before);
      toast.error(t.activity.removeFailed, { description: describeError(error) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <SettingsGroup title={t.activity.comments} id="comments">
        <Collapsible
          items={activity.comments}
          empty={t.activity.noComments}
          render={(comment) => (
            <li key={comment.id} className={ROW}>
              <div className="min-w-0 flex-1">
                <Link href={`/p/${comment.post}`} className="block truncate text-[13px] text-muted hover:text-ink">
                  {comment.postTitle ? <SafeText text={comment.postTitle} /> : t.activity.unknownPost}
                </Link>
                <p className="mt-0.5 line-clamp-2 text-[15px] leading-snug wrap-anywhere">
                  <SafeText text={comment.body} />
                </p>
                <p className="mt-0.5 text-[12px] text-faint">{timeAgo(comment.createdAt)}</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                loading={busy === `comment:${comment.id}`}
                disabled={busy !== null}
                aria-label={t.activity.removeAria(comment.body.slice(0, 40))}
                onClick={() =>
                  void remove({
                    key: `comment:${comment.id}`,
                    run: () => api.deleteComment(comment.post, comment.id),
                    drop: (data) => ({ ...data, comments: data.comments.filter((row) => row.id !== comment.id) }),
                  })
                }
              >
                {t.activity.remove}
              </Button>
            </li>
          )}
        />
      </SettingsGroup>

      <SettingsGroup title={t.activity.likes} id="likes">
        <Collapsible
          items={activity.likes}
          empty={t.activity.noLikes}
          render={(like) => (
            <li key={like.post} className={ROW}>
              <div className="min-w-0 flex-1">
                <Link href={`/p/${like.post}`} className="block truncate text-[15px] font-medium hover:underline">
                  {like.postTitle ? <SafeText text={like.postTitle} /> : t.activity.unknownPost}
                </Link>
                <p className="mt-0.5 text-[12px] text-faint">{timeAgo(like.createdAt)}</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                loading={busy === `like:${like.post}`}
                disabled={busy !== null}
                aria-label={t.activity.unlikeAria(like.postTitle ?? t.activity.unknownPost)}
                onClick={() =>
                  void remove({
                    key: `like:${like.post}`,
                    run: () => api.like(like.post, false),
                    drop: (data) => ({ ...data, likes: data.likes.filter((row) => row.post !== like.post) }),
                  })
                }
              >
                {t.activity.unlike}
              </Button>
            </li>
          )}
        />
      </SettingsGroup>

      <SettingsGroup title={t.activity.following} id="following">
        <Collapsible
          items={activity.following}
          empty={t.activity.noFollowing}
          render={(person) => (
            <li key={person.wallet} className={ROW}>
              <Link
                href={`/u/${person.username ?? person.wallet}`}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-lg"
              >
                <Avatar author={person} size={36} />
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-medium">{nameOf(person)}</span>
                  <span className="block truncate text-[13px] text-muted">{handleOf(person)}</span>
                </span>
              </Link>
              <Button
                variant="ghost"
                size="sm"
                loading={busy === `follow:${person.wallet}`}
                disabled={busy !== null}
                aria-label={t.activity.unfollowAria(handleOf(person))}
                onClick={() =>
                  void remove({
                    key: `follow:${person.wallet}`,
                    run: () => api.follow(person.wallet, false),
                    drop: (data) => ({
                      ...data,
                      following: data.following.filter((row) => row.wallet !== person.wallet),
                    }),
                  })
                }
              >
                {t.activity.unfollow}
              </Button>
            </li>
          )}
        />
      </SettingsGroup>

      <SettingsGroup title={t.activity.stories} id="stories">
        <Collapsible
          items={activity.stories}
          empty={t.activity.noStories}
          render={(story) => {
            const expires = Math.floor(new Date(story.expiresAt).getTime() / 1000);
            const live = now === 0 || expires > now;
            return (
              <li key={story.id} className={ROW}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-medium">
                    {t.activity.storyKinds[story.kind]}
                    <span className="font-normal text-muted"> · {t.composer.access[story.access].label}</span>
                  </p>
                  <p className="mt-0.5 text-[12px] text-faint">
                    {timeAgo(story.createdAt)} ·{" "}
                    {live && now !== 0 ? t.activity.storyLive(timeLeft(expires, now).label) : live ? "" : t.activity.storyExpired}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  loading={busy === `story:${story.id}`}
                  disabled={busy !== null}
                  aria-label={t.activity.removeAria(t.activity.storyKinds[story.kind])}
                  onClick={() =>
                    void remove({
                      key: `story:${story.id}`,
                      run: () => api.deleteStory(story.id),
                      drop: (data) => ({ ...data, stories: data.stories.filter((row) => row.id !== story.id) }),
                    })
                  }
                >
                  {t.activity.remove}
                </Button>
              </li>
            );
          }}
        />
      </SettingsGroup>
    </>
  );
}
