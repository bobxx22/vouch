"use client";

import { clsx } from "clsx";
import {
  Droplets,
  LayoutGrid,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  UserRound,
} from "lucide-react";
import { usePathname } from "next/navigation";
import { type ReactNode, Suspense, useEffect } from "react";

import { WalletButton } from "@/components/wallet/wallet-button";

import { NotificationBell } from "./notification-bell";
import { StreamerIndicator } from "./streamer";
import { AppLink as Link } from "@/components/ui/sensitive";
import { useMyProfile, useWallet } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import { getPrefs, setPref, usePrefs } from "@/lib/client/prefs";

import { WalletDock } from "./wallet-dock";
import { Wordmark } from "./wordmark";

type NavItem = {
  /** Stable name of the destination; the label changes with the language. */
  id: string;
  href: string;
  label: string;
  icon: ReactNode;
  match: (path: string) => boolean;
  /** The bottom tab bar's own rule, where it differs (phones have no Settings item). */
  tabMatch?: (path: string) => boolean;
};

function useNavItems(): NavItem[] {
  const { address } = useWallet();
  const profile = useMyProfile();
  const username = profile.data?.username;
  const t = useT();
  const profileHref = username ? `/u/${username}` : address ? `/u/${address}` : "/u/me";
  return [
    {
      id: "feed",
      href: "/",
      label: t.shell.feed,
      icon: <LayoutGrid className="size-[22px] shrink-0" aria-hidden />,
      match: (path) => path === "/" || path.startsWith("/p/"),
    },
    {
      id: "create",
      href: "/create",
      label: t.shell.create,
      icon: <Plus className="size-[22px] shrink-0" aria-hidden />,
      match: (path) => path.startsWith("/create"),
    },
    {
      id: "faucet",
      href: "/faucet",
      label: t.shell.faucet,
      icon: <Droplets className="size-[22px] shrink-0" aria-hidden />,
      match: (path) => path.startsWith("/faucet"),
    },
    {
      id: "profile",
      href: profileHref,
      label: t.shell.profile,
      icon: <UserRound className="size-[22px] shrink-0" aria-hidden />,
      match: (path) => path.startsWith("/u/"),
      // Phones reach Settings from the profile, so the tab stays lit there.
      tabMatch: (path) => path.startsWith("/u/") || path.startsWith("/settings"),
    },
  ];
}

// ---------------------------------------------------------------------------
// Left rail (wide screens)
// ---------------------------------------------------------------------------

const RAIL_ID = "app-rail";

/**
 * One row of the rail. The horizontal padding makes the row exactly as wide as the collapsed
 * rail's inner width when only the 22px icon is left (13 + 22 + 13 = 48), so icons do not move
 * at all while the rail opens and closes: only its edge travels.
 */
const RAIL_ITEM =
  "group/rail pressable relative flex h-11 w-full items-center gap-3 rounded-lg px-[13px] text-left text-[15px] font-medium focus-visible:-outline-offset-2";

/** Visible label of a rail row. It is clipped by the narrowing rail, never removed. */
function RailLabel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={clsx("min-w-0 flex-1 overflow-hidden whitespace-nowrap", className)}>
      {children}
    </span>
  );
}

/**
 * The same words as a tooltip next to the icon, for the collapsed rail. Hidden from assistive
 * technology by default because the clipped label is still there to be read.
 */
function RailTip({ children, exposed = false }: { children: ReactNode; exposed?: boolean }) {
  return (
    <span
      aria-hidden={exposed ? undefined : true}
      className={clsx(
        "pointer-events-none absolute top-1/2 left-[calc(100%+1.25rem)] z-10 hidden w-max max-w-64 items-center gap-2",
        "rounded-lg border border-line-strong bg-elev-2 px-2.5 py-1.5 text-[13px] leading-snug font-medium whitespace-normal text-ink",
        "shadow-[0_12px_32px_rgb(0_0_0/0.5)]",
        // Shown after the rail has finished moving, hidden at once.
        "-translate-x-1 -translate-y-1/2 opacity-0 transition-[opacity,translate] duration-150 ease-out motion-reduce:transition-none",
        "rail-collapsed:flex",
        "group-hover/rail:translate-x-0 group-hover/rail:opacity-100 group-hover/rail:delay-200",
        "group-focus-visible/rail:translate-x-0 group-focus-visible/rail:opacity-100 group-focus-visible/rail:delay-200",
      )}
    >
      {children}
    </span>
  );
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-[5px] border border-line-strong px-1 font-mono text-[11px] font-medium text-muted">
      {children}
    </kbd>
  );
}

function toggleSidebar(): void {
  setPref("sidebar", getPrefs().sidebar === "collapsed" ? "expanded" : "collapsed");
}

/** True while the keyboard is being used to type somewhere. */
function isTyping(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  return Boolean(
    element && (/^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName) || element.isContentEditable),
  );
}

/** "[" collapses and expands the rail, wherever the focus is, unless something is being typed. */
function useSidebarHotkey(): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      // The physical key as well as the character: on a Cyrillic layout the same key types
      // a letter, and the shortcut should not depend on the input language.
      if (event.key !== "[" && event.code !== "BracketLeft") return;
      if (isTyping(event.target)) return;
      // The rail only exists on wide screens, and a sheet or the story player owns the keys
      // while it is open.
      if (!window.matchMedia("(min-width: 1024px)").matches) return;
      if (document.querySelector('[role="dialog"]:not([data-state="closed"])')) return;
      toggleSidebar();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

function RailToggle() {
  const collapsed = usePrefs().sidebar === "collapsed";
  const t = useT();
  return (
    <button
      type="button"
      onClick={toggleSidebar}
      aria-label={collapsed ? t.shell.expandSidebar : t.shell.collapseSidebar}
      aria-controls={RAIL_ID}
      aria-keyshortcuts="["
      className={clsx(RAIL_ITEM, "text-muted hover:bg-white/5 hover:text-ink")}
    >
      {/* Both icons are rendered and CSS picks one, so the right one is there in the first frame. */}
      <PanelLeftClose className="size-[22px] shrink-0 rail-collapsed:hidden" aria-hidden />
      <PanelLeftOpen className="hidden size-[22px] shrink-0 rail-collapsed:block" aria-hidden />
      <RailLabel className="flex items-center justify-between gap-3">
        {t.shell.collapse}
        <Kbd>[</Kbd>
      </RailLabel>
      <RailTip>
        {t.shell.expand}
        <Kbd>[</Kbd>
      </RailTip>
    </button>
  );
}

function RailSettingsView({ pathname }: { pathname: string | null }) {
  const t = useT();
  const active = pathname !== null && pathname.startsWith("/settings");
  return (
    <Link
      href="/settings"
      aria-current={active ? "page" : undefined}
      className={clsx(
        RAIL_ITEM,
        active ? "bg-white/8 text-ink" : "text-muted hover:bg-white/5 hover:text-ink",
      )}
    >
      <Settings className="size-[22px] shrink-0" aria-hidden />
      <RailLabel>{t.common.settings}</RailLabel>
      <RailTip>{t.common.settings}</RailTip>
    </Link>
  );
}

function RailSettingsWithPath() {
  return <RailSettingsView pathname={usePathname()} />;
}

/** Settings in the rail; the path is read behind a boundary, like the navigation's. */
function RailSettings() {
  return (
    <Suspense fallback={<RailSettingsView pathname={null} />}>
      <RailSettingsWithPath />
    </Suspense>
  );
}

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------

/** Navigation links for the left rail (wide screens) or the bottom tab bar (phones). */
function NavView({ variant, pathname }: { variant: "rail" | "tabs"; pathname: string | null }) {
  const items = useNavItems();
  const t = useT();
  if (variant === "rail") {
    return (
      <nav className="mt-10 flex flex-col gap-1" aria-label={t.shell.mainNav}>
        {items.map((item) => {
          const active = pathname !== null && item.match(pathname);
          return (
            <Link
              key={item.id}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={clsx(
                RAIL_ITEM,
                active ? "bg-white/8 text-ink" : "text-muted hover:bg-white/5 hover:text-ink",
              )}
            >
              {/* As in the tab bar on phones: creating is the action, so its icon sits on the
                  white pill. Same footprint as the other icons, so nothing moves in the rail. */}
              {item.id === "create" ? (
                <span className="flex size-[22px] shrink-0 items-center justify-center rounded-[7px] bg-white text-black [&>svg]:size-4">
                  {item.icon}
                </span>
              ) : (
                item.icon
              )}
              <RailLabel>{item.label}</RailLabel>
              <RailTip>{item.label}</RailTip>
            </Link>
          );
        })}
      </nav>
    );
  }
  return (
    <ul className="mx-auto flex h-[var(--tabbar-h)] max-w-md items-stretch">
      {items.map((item) => {
        const active = pathname !== null && (item.tabMatch ?? item.match)(pathname);
        return (
          <li key={item.id} className="min-w-0 flex-1">
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={clsx(
                "pressable flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium focus-visible:-outline-offset-4",
                active ? "text-ink" : "text-faint hover:text-muted",
              )}
            >
              {/* Creating is the action of the bar, not just a place: its icon sits on the
                  one white pill, as the primary action does everywhere else. */}
              {item.id === "create" ? (
                <span className="flex h-[26px] w-10 items-center justify-center rounded-[9px] bg-white text-black [&>svg]:size-[18px]">
                  {item.icon}
                </span>
              ) : (
                item.icon
              )}
              <span className="max-w-full truncate px-1">{item.label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function NavWithPath({ variant }: { variant: "rail" | "tabs" }) {
  return <NavView variant={variant} pathname={usePathname()} />;
}

/**
 * The current path is request-time data on dynamic routes. Reading it inside a Suspense
 * boundary keeps the rest of the frame in the prerendered shell; until it resolves the links
 * render without an active state.
 */
function Nav({ variant }: { variant: "rail" | "tabs" }) {
  return (
    <Suspense fallback={<NavView variant={variant} pathname={null} />}>
      <NavWithPath variant={variant} />
    </Suspense>
  );
}

/**
 * App frame. Phones get a top bar and a bottom tab bar; wide screens get a left rail that
 * can be collapsed to its icons. Content sits in the middle column either way.
 *
 * The rail's width is one CSS variable (`--rail-w`). The rail and the content column both
 * read it and animate their own property, so they move as one piece, and the saved state is
 * applied by CSS before the app has loaded.
 */
export function AppShell({ children }: { children: ReactNode }) {
  useSidebarHotkey();
  const t = useT();
  return (
    <div className="min-h-dvh lg:pl-[var(--rail-w)] lg:transition-[padding-left] lg:duration-200 lg:ease-out motion-reduce:transition-none">
      {/* First stop for the keyboard: jumps over the rail and the top bar. Invisible until focused. */}
      <a
        href="#content"
        className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:top-3 focus-visible:left-3 focus-visible:z-50 focus-visible:rounded-full focus-visible:bg-white focus-visible:px-4 focus-visible:py-2 focus-visible:text-[13px] focus-visible:font-medium focus-visible:text-black"
      >
        {t.shell.skipToContent}
      </a>
      {/* Left rail (desktop) */}
      <aside
        id={RAIL_ID}
        className="fixed inset-y-0 left-0 z-30 hidden w-[var(--rail-w)] flex-col border-r border-line bg-bg px-3 pt-5 pb-4 transition-[width] duration-200 ease-out motion-reduce:transition-none lg:flex"
      >
        {/* Clipped at the rail's edge: collapsed, only the mark is left of the wordmark. */}
        <Link
          href="/"
          className="flex h-8 items-center overflow-hidden rounded-md px-[11px]"
          aria-label={t.shell.home}
        >
          <Wordmark />
        </Link>
        <Nav variant="rail" />
        <div className="mt-auto flex flex-col gap-1 border-t border-line pt-3">
          <RailSettings />
          <RailToggle />
        </div>
      </aside>

      {/* Top bar (phones). Wide screens have no bar: the wordmark is in the rail and the
          wallet floats in a corner (below), so the page starts at the top of the window. */}
      <header className="pt-safe chrome sticky top-0 z-20 border-b border-line lg:hidden">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4">
          <Link href="/" className="rounded-md" aria-label={t.shell.home}>
            <Wordmark compact />
          </Link>
          <div className="flex min-w-0 items-center gap-2">
            <StreamerIndicator />
            <NotificationBell />
            <WalletButton />
          </div>
        </div>
      </header>
      <WalletDock>
        <StreamerIndicator />
        <NotificationBell />
        <WalletButton />
      </WalletDock>

      <main
        id="content"
        tabIndex={-1}
        className="mx-auto w-full max-w-5xl px-4 pt-5 pb-[calc(var(--tabbar-h)+var(--safe-bottom)+1.5rem)] outline-none lg:px-8 lg:pb-12 lg:max-xl:pt-[4.5rem]"
      >
        {children}
      </main>

      {/* Bottom tab bar (phones) */}
      <nav
        aria-label={t.shell.mainNav}
        className="pb-safe chrome fixed inset-x-0 bottom-0 z-30 border-t border-line lg:hidden"
      >
        <Nav variant="tabs" />
      </nav>
    </div>
  );
}
