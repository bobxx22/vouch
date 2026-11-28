"use client";

import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  CircleDashed,
  Coins,
  Disc3,
  HandHeart,
  MessageCircle,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";

import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { SafeText, useAppNavigate } from "@/components/ui/sensitive";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/client/api";
import { describeError } from "@/lib/client/errors";
import { formatUsd, handleOf, timeAgo } from "@/lib/client/format";
import { useEnsureSession, useSession, useWallet } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import type { Dictionary } from "@/lib/i18n";
import {
  NOTIFICATION_KINDS,
  type NotificationDto,
  type NotificationKind,
} from "@/lib/shared/notifications";

import { SettingsGroup, SettingsHeader, SettingsRow } from "./rows";

const KIND_ICONS: Record<NotificationKind, ReactNode> = {
  contribution: <Coins className="size-4" aria-hidden />,
  tip: <HandHeart className="size-4" aria-hidden />,
  comment: <MessageCircle className="size-4" aria-hidden />,
  follower: <UserPlus className="size-4" aria-hidden />,
  promise: <ShieldCheck className="size-4" aria-hidden />,
  wheel: <Disc3 className="size-4" aria-hidden />,
  story: <CircleDashed className="size-4" aria-hidden />,
};

/** Notifications: the inbox, and which kinds to collect. */
export function NotificationSettings() {
  const t = useT();
  const section = t.settingsNav.sections.notifications;
  const { address, ready } = useWallet();
  const session = useSession();
  const signedIn = Boolean(address) && session.wallet === address;

  return (
    <div>
      <SettingsHeader title={section.title} description={section.description} />
      {!ready || session.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : signedIn ? (
        <>
          <Inbox />
          <Kinds />
        </>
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
      <p className="max-w-lg text-[15px] leading-relaxed text-muted">{t.notifications.signIn}</p>
      <Button
        className="mt-4"
        size="sm"
        loading={busy}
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

/** The sentence of one notification, in the language on screen. */
function describe(item: NotificationDto, t: Dictionary): string {
  const n = t.notifications.text;
  const actor = item.actor ? handleOf(item.actor) : n.someone;
  const title = item.postTitle ?? n.aPost;
  const amount = item.amount ? formatUsd(item.amount) : "";
  switch (item.kind) {
    case "contribution":
      return n.contribution(actor, amount, title);
    case "tip":
      return n.tip(actor, amount);
    case "comment":
      return n.comment(actor, title);
    case "follower":
      return n.follower(actor);
    case "story":
      return n.story(actor, item.gated);
    case "promise":
      switch (item.event) {
        case "proofApproved":
          return n.proofApproved(actor, title);
        case "promiseDisputed":
          return n.promiseDisputed(actor, title);
        case "ruledKept":
          return n.ruledKept(title);
        case "ruledBroken":
          return n.ruledBroken(title);
        default:
          return n.proofSubmitted(actor, title);
      }
    case "wheel":
      return item.event === "settled" ? n.settled(title, item.text) : n.spinning(title);
  }
}

/** Where a notification leads: the post it is about, or the person who did it. */
function targetOf(item: NotificationDto): string | null {
  if (item.post) return `/p/${item.post}`;
  if (item.actor) return `/u/${item.actor.username ?? item.actor.wallet}`;
  return null;
}

function Inbox() {
  const t = useT();
  const { address } = useWallet();
  const queryClient = useQueryClient();
  const navigate = useAppNavigate();
  const [marking, setMarking] = useState(false);
  const pages = useInfiniteQuery({
    queryKey: ["notifications", "list", address],
    queryFn: ({ pageParam }) => api.notifications(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextBefore,
    staleTime: 5_000,
    refetchInterval: 30_000,
  });
  const items = pages.data?.pages.flatMap((page) => page.items) ?? [];
  const unread = pages.data?.pages[0]?.unread ?? 0;

  // What arrived while the inbox was open counts as seen when the inbox is left.
  useEffect(() => {
    return () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications", "count"] });
    };
  }, [queryClient]);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["notifications", "list"] }),
      queryClient.invalidateQueries({ queryKey: ["notifications", "count"] }),
    ]);

  const markAll = async () => {
    setMarking(true);
    try {
      await api.markRead({ all: true });
      await refresh();
    } catch (error) {
      toast.error(t.notifications.saveFailed, { description: describeError(error) });
    } finally {
      setMarking(false);
    }
  };

  const open = (item: NotificationDto) => {
    if (!item.read) void api.markRead({ ids: [item.id] }).then(refresh).catch(() => undefined);
    const target = targetOf(item);
    if (target) navigate.push(target);
  };

  return (
    <SettingsGroup title={t.notifications.inbox} id="inbox">
      <div className="flex items-center justify-between gap-3 py-3">
        <p className="text-[13px] text-muted" aria-live="polite">
          {t.notifications.unreadCount(unread)}
        </p>
        <Button
          variant="ghost"
          size="sm"
          className="-mr-3"
          loading={marking}
          disabled={unread === 0}
          onClick={() => void markAll()}
        >
          {t.notifications.markAllRead}
        </Button>
      </div>
      {pages.isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : items.length === 0 ? (
        <div className="flex gap-3 border-t border-line py-5 text-muted">
          <Bell className="mt-0.5 size-5 shrink-0" aria-hidden />
          <p className="max-w-lg text-[14px] leading-relaxed">{t.notifications.empty}</p>
        </div>
      ) : (
        <ul className="border-t border-line">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => open(item)}
                className="pressable flex w-full items-start gap-3 border-b border-line py-3.5 text-left hover:bg-white/[0.02] focus-visible:-outline-offset-2"
              >
                <span className="relative shrink-0">
                  {item.actor ? (
                    <Avatar author={item.actor} size={36} />
                  ) : (
                    <span className="flex size-9 items-center justify-center rounded-full border border-line-strong text-muted">
                      {KIND_ICONS[item.kind]}
                    </span>
                  )}
                  {item.actor ? (
                    <span className="absolute -right-1 -bottom-1 flex size-5 items-center justify-center rounded-full border border-line-strong bg-elev text-muted [&_svg]:size-3">
                      {KIND_ICONS[item.kind]}
                    </span>
                  ) : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={item.read ? "block text-[14px] leading-snug text-ink/80" : "block text-[14px] leading-snug font-medium"}>
                    <SafeText text={describe(item, t)} />
                  </span>
                  {item.kind === "comment" && item.text ? (
                    <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-muted wrap-anywhere">
                      <SafeText text={item.text} />
                    </span>
                  ) : null}
                  <span className="mt-1 block text-[12px] text-faint">{timeAgo(item.createdAt)}</span>
                </span>
                {item.read ? null : (
                  <span className="mt-2 size-2 shrink-0 rounded-full bg-green" aria-label={t.notifications.unread} />
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      {pages.hasNextPage ? (
        <Button
          variant="ghost"
          size="sm"
          className="mt-2 -ml-4"
          loading={pages.isFetchingNextPage}
          onClick={() => void pages.fetchNextPage()}
        >
          {t.notifications.loadMore}
        </Button>
      ) : null}
    </SettingsGroup>
  );
}

function Kinds() {
  const t = useT();
  const { address } = useWallet();
  const queryClient = useQueryClient();
  const settings = useQuery({
    queryKey: ["notifications", "settings", address],
    queryFn: api.notificationSettings,
    staleTime: 60_000,
  });
  const [saving, setSaving] = useState<NotificationKind | null>(null);
  const muted = settings.data?.muted ?? [];

  const toggle = async (kind: NotificationKind, on: boolean) => {
    const next = on ? muted.filter((item) => item !== kind) : [...muted, kind];
    setSaving(kind);
    const key = ["notifications", "settings", address];
    const before = queryClient.getQueryData(key);
    queryClient.setQueryData(key, { muted: next });
    try {
      await api.saveNotificationSettings(next);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["notifications", "list"] }),
        queryClient.invalidateQueries({ queryKey: ["notifications", "count"] }),
      ]);
    } catch (error) {
      queryClient.setQueryData(key, before);
      toast.error(t.notifications.saveFailed, { description: describeError(error) });
    } finally {
      setSaving(null);
    }
  };

  return (
    <SettingsGroup title={t.notifications.switches} id="kinds">
      <p className="pt-4 text-[13px] leading-snug text-muted">{t.notifications.switchesHint}</p>
      {settings.isLoading ? (
        <Skeleton className="mt-4 h-64 w-full" />
      ) : (
        NOTIFICATION_KINDS.map((kind) => (
          <SettingsRow
            key={kind}
            inline
            label={t.notifications.kinds[kind].label}
            hint={t.notifications.kinds[kind].hint}
          >
            <div className="flex">
              <Switch
                label={t.notifications.kinds[kind].label}
                checked={!muted.includes(kind)}
                disabled={saving !== null}
                onChange={(on) => void toggle(kind, on)}
              />
            </div>
          </SettingsRow>
        ))
      )}
    </SettingsGroup>
  );
}
