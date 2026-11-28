"use client";

import { Bell } from "lucide-react";

import { AppLink as Link } from "@/components/ui/sensitive";
import { useSession, useUnreadCount, useWallet } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";

/**
 * The way to notifications from every screen, with the number of unread ones. Shown once the
 * connected wallet is signed in, because notifications belong to a session.
 */
export function NotificationBell() {
  const t = useT();
  const { address } = useWallet();
  const session = useSession();
  const unread = useUnreadCount();
  if (!address || session.wallet !== address) return null;
  return (
    <Link
      href="/settings/notifications"
      aria-label={t.notifications.bell(unread)}
      className="pressable relative flex size-9 shrink-0 items-center justify-center rounded-full border border-line-strong text-muted hover:border-white/40 hover:text-ink"
    >
      <Bell className="size-[18px]" aria-hidden />
      {unread > 0 ? (
        <span
          aria-hidden
          className="nums absolute -top-1 -right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-green px-1 text-[10px] font-semibold text-black ring-2 ring-bg"
        >
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}
    </Link>
  );
}
