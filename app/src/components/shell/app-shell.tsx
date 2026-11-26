"use client";

import { clsx } from "clsx";
import { Droplets, LayoutGrid, Plus, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, Suspense } from "react";

import { WalletButton } from "@/components/wallet/wallet-button";
import { useMyProfile, useWallet } from "@/lib/client/hooks";

import { Wordmark } from "./wordmark";

type NavItem = {
  href: string;
  label: string;
  icon: ReactNode;
  match: (path: string) => boolean;
};

function useNavItems(): NavItem[] {
  const { address } = useWallet();
  const profile = useMyProfile();
  const username = profile.data?.username;
  const profileHref = username ? `/u/${username}` : address ? `/u/${address}` : "/u/me";
  return [
    {
      href: "/",
      label: "Feed",
      icon: <LayoutGrid className="size-[22px]" aria-hidden />,
      match: (path) => path === "/" || path.startsWith("/p/"),
    },
    {
      href: "/create",
      label: "Create",
      icon: <Plus className="size-[22px]" aria-hidden />,
      match: (path) => path.startsWith("/create"),
    },
    {
      href: "/faucet",
      label: "Faucet",
      icon: <Droplets className="size-[22px]" aria-hidden />,
      match: (path) => path.startsWith("/faucet"),
    },
    {
      href: profileHref,
      label: "Profile",
      icon: <UserRound className="size-[22px]" aria-hidden />,
      match: (path) => path.startsWith("/u/"),
    },
  ];
}

/** Navigation links for the left rail (wide screens) or the bottom tab bar (phones). */
function NavView({ variant, pathname }: { variant: "rail" | "tabs"; pathname: string | null }) {
  const items = useNavItems();
  if (variant === "rail") {
    return (
      <nav className="mt-10 flex flex-col gap-1" aria-label="Main">
        {items.map((item) => {
          const active = pathname !== null && item.match(pathname);
          return (
            <Link
              key={item.label}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={clsx(
                "pressable flex h-12 items-center gap-3 px-3 text-[15px] font-semibold outline-none focus-visible:bg-white/8",
                active ? "bg-white/8 text-ink" : "text-muted hover:text-ink",
              )}
            >
              {item.icon}
              {item.label}
            </Link>
          );
        })}
      </nav>
    );
  }
  return (
    <ul className="mx-auto flex h-[var(--tabbar-h)] max-w-md items-stretch">
      {items.map((item) => {
        const active = pathname !== null && item.match(pathname);
        return (
          <li key={item.label} className="flex-1">
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={clsx(
                "pressable flex h-full flex-col items-center justify-center gap-1 text-[11px] font-semibold outline-none focus-visible:bg-white/8",
                active ? "text-ink" : "text-faint",
              )}
            >
              {item.icon}
              {item.label}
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
 * App frame. Phones get a top bar and a bottom tab bar; wide screens get a left rail.
 * Content sits in the middle column either way.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh lg:pl-60">
      {/* Left rail (desktop) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-bg px-5 py-6 lg:flex">
        <Link href="/" className="outline-none" aria-label="Vouch home">
          <Wordmark />
        </Link>
        <Nav variant="rail" />
        <div className="mt-auto text-[12px] leading-relaxed text-faint">
          Running on Solana devnet.
          <br />
          All money here is test money.
        </div>
      </aside>

      {/* Top bar */}
      <header className="pt-safe sticky top-0 z-20 border-b border-line bg-bg/92 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 lg:px-8">
          <Link href="/" className="outline-none lg:hidden" aria-label="Vouch home">
            <Wordmark compact />
          </Link>
          <span className="slant hidden h-6 items-center bg-white/10 px-2.5 text-[11px] font-bold text-muted [--slant-h:1.5rem] lg:inline-flex">
            devnet
          </span>
          <WalletButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl px-4 pt-5 pb-[calc(var(--tabbar-h)+var(--safe-bottom)+1.5rem)] lg:px-8 lg:pb-12">
        {children}
      </main>

      {/* Bottom tab bar (phones) */}
      <nav
        aria-label="Main"
        className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 backdrop-blur-md lg:hidden"
      >
        <Nav variant="tabs" />
      </nav>
    </div>
  );
}
