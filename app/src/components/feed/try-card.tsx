"use client";

import { useConnect } from "@solana/kit-plugin-wallet/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { clsx } from "clsx";
import { ArrowRight, Check, ChevronDown, ChevronUp, ExternalLink, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { KindGlyph } from "@/components/post/post-bits";
import { Button, buttonClasses } from "@/components/ui/button";
import { AppLink as Link, useAppNavigate } from "@/components/ui/sensitive";
import { ShaderArt } from "@/components/ui/shader-art";
import { api } from "@/lib/client/api";
import { DEMO_WALLET_NAME } from "@/lib/client/demo-wallet";
import { describeError } from "@/lib/client/errors";
import { formatUsd } from "@/lib/client/format";
import { useBalances, useWallet } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import { useStreamer } from "@/lib/client/streamer";
import { ONBOARDING_STEPS } from "@/lib/shared/onboarding";
import { explorerTxUrl, IS_TEST_NETWORK } from "@/lib/solana/deployment";

/** "collapsed" or "closed"; nothing means open. Kept in this browser only. */
const STATE_KEY = "vouch.try-card";
/** "closed" once the visitor dismissed the introduction. */
const INTRO_KEY = "vouch.intro-card";
/** Set once the demo wallet was connected for a first visit, so it never happens twice. */
const AUTOCONNECT_KEY = "vouch.try-autoconnected";
const listeners = new Set<() => void>();

function readState(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function writeState(key: string, value: string): void {
  try {
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  } catch {
    // Without storage the choice lasts until the page reloads.
  }
  listeners.forEach((listener) => listener());
}

function useCardState(key: string): string {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => readState(key),
    // The server and the first render agree on "closed": the card appears after hydration.
    () => "closed",
  );
}

const iconButtonClass =
  "pressable flex size-9 items-center justify-center rounded-full text-muted hover:bg-white/8 hover:text-ink";

/**
 * What Vouch is, in one claim and one line, over the brand's artwork, with the three kinds of
 * post as shortcuts into the feed. Shown to every visitor until they close it.
 */
export function IntroCard({ onPickKind }: { onPickKind?: (kind: "ask" | "promise" | "auction") => void }) {
  const t = useT();
  const c = t.tryCard;
  const state = useCardState(INTRO_KEY);
  if (state === "closed") return null;
  return (
    <section
      aria-label={`${c.claim} ${c.claimRest}`}
      className="relative mt-4 overflow-hidden rounded-2xl border border-line-strong bg-bg lg:mt-0"
    >
      {/* The artwork of the first screen: the brand's ribbons, quiet behind the copy. */}
      <ShaderArt variant="hero" />
      {/* Keeps the copy on the left at 4.5:1 or better over the brightest ribbon. In the page's
          own colour, so the card belongs to either theme. */}
      <div
        className="absolute inset-0 bg-[linear-gradient(105deg,color-mix(in_srgb,var(--color-bg)_86%,transparent)_0%,color-mix(in_srgb,var(--color-bg)_62%,transparent)_48%,color-mix(in_srgb,var(--color-bg)_18%,transparent)_100%)]"
        aria-hidden
      />

      <div className="relative px-4 pt-4 pb-4 sm:px-6 sm:pb-5">
        <div className="flex items-center justify-between gap-3">
          <p className="eyebrow flex items-center gap-2 text-muted">
            <span className="size-1.5 rounded-full bg-green" aria-hidden />
            {c.eyebrow}
          </p>
          <button
            type="button"
            onClick={() => writeState(INTRO_KEY, "closed")}
            aria-label={c.close}
            className={clsx("-mr-2", iconButtonClass)}
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <h2 className="display mt-3 text-[30px] text-balance min-[390px]:text-[34px] sm:text-[42px]">
          {c.claim}
          <span className="block font-light text-ink/60">{c.claimRest}</span>
        </h2>
        <p className="mt-3 max-w-[34rem] text-[15px] leading-relaxed text-ink/80 sm:text-[16px]">{c.lead}</p>

        {/* The three kinds of post, each a shortcut to its part of the feed. */}
        <ul aria-label={c.kindsAria} className="mt-4 grid grid-cols-3 gap-2 sm:mt-5 sm:gap-3">
          {KINDS.map((kind) => (
            <li key={kind} className="min-w-0">
              <button
                type="button"
                onClick={() => onPickKind?.(kind)}
                className="pressable flex h-full w-full flex-col items-start gap-1 rounded-xl border border-white/12 bg-black/50 p-3 text-left transition-colors duration-200 hover:border-white/30 hover:bg-black/70 sm:p-3.5"
              >
                <span className="flex min-w-0 items-center gap-2 text-[14px] font-medium">
                  <KindGlyph kind={kind} className="size-4" />
                  <span className="truncate">{t.post.kinds[kind]}</span>
                </span>
                <span className="hidden text-[12.5px] leading-snug text-muted sm:block">{c.kinds[kind]}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/**
 * The whole product to try in half a minute, in a card of its own below the introduction. The
 * demo wallet is one tap, test money another, and then four things to do, each checked off by
 * itself when its transaction is confirmed on-chain, with a link to that transaction.
 *
 * Collapsed it is a single row with the meter; closed (or finished) it is gone for good, and
 * the feed starts with the posts.
 */
export function TryCard() {
  const t = useT();
  const c = t.tryCard;
  const state = useCardState(STATE_KEY);
  const streamer = useStreamer();
  const { client, address, wallets, ready } = useWallet();
  const { dispatchAsync: connect, isRunning: connecting } = useConnect(client);
  const balances = useBalances(address);
  const queryClient = useQueryClient();
  const navigate = useAppNavigate();
  const [funding, setFunding] = useState(false);
  // Phones show the next step only, until the visitor asks for the list.
  const [showAll, setShowAll] = useState(false);

  const steps = useQuery({
    queryKey: ["onboarding", address],
    queryFn: () => api.onboarding(address!),
    enabled: Boolean(address) && state !== "closed",
    refetchInterval: 10_000,
  });
  // Where each step can be done: the first open posts of each kind, and a creator with a
  // supporter-only story.
  const targets = useQuery({
    queryKey: ["feed", "try-targets"],
    queryFn: async () => {
      const [feed, tray] = await Promise.all([api.feed({ limit: 24 }), api.storyTray()]);
      const fundraiser = feed.posts.find((post) => post.kind !== "auction");
      const wheel = feed.posts.find((post) => post.kind === "auction");
      const gated = tray.tray.find((item) => item.hasLocked)?.author ?? feed.posts[0]?.author;
      return {
        back: fundraiser ? `/p/${fundraiser.address}` : "/",
        wheel: wheel ? `/p/${wheel.address}` : "/?kind=auction",
        tip: gated ? `/u/${gated.username ?? gated.wallet}` : "/",
        unlock: gated ? `/u/${gated.username ?? gated.wallet}` : "/",
        hasLockedStory: tray.tray.some((item) => item.hasLocked),
      };
    },
    enabled: state !== "closed",
    staleTime: 60_000,
  });

  // A first visit opens with the demo wallet already connected: one tap fewer for a judge
  // with half a minute. Only once per browser, so a disconnect is respected afterwards.
  const tried = useRef(false);
  useEffect(() => {
    if (tried.current || !ready || address || state === "closed" || !IS_TEST_NETWORK) return;
    let attempted = false;
    try {
      attempted = window.localStorage.getItem(AUTOCONNECT_KEY) !== null;
    } catch {
      attempted = true;
    }
    const demo = wallets.find((wallet) => wallet.name === DEMO_WALLET_NAME);
    if (attempted || !demo) return;
    tried.current = true;
    try {
      window.localStorage.setItem(AUTOCONNECT_KEY, "1");
    } catch {
      // Without storage it is tried in this page only.
    }
    void connect(demo).catch(() => undefined);
  }, [ready, address, state, wallets, connect]);

  // A demo for test networks only, and never on a stream (it is about one's own wallet).
  if (!IS_TEST_NETWORK || streamer || state === "closed") return null;
  const done = steps.data;
  const usdc = balances.data?.usdc ?? 0n;
  // Stories live for 24 hours. With no locked one to open, that step is left out instead of
  // sending the visitor to a page where it cannot be done.
  const onChainSteps = ONBOARDING_STEPS.filter(
    (step) => step !== "unlock" || Boolean(done && done.unlock !== null) || targets.data?.hasLockedStory !== false,
  );
  const onChainDone = onChainSteps.filter((step) => done && done[step] !== null).length;
  const total = onChainSteps.length + 2;
  const completed = (address ? 1 : 0) + (usdc > 0n ? 1 : 0) + onChainDone;
  if (completed === total) return null;
  const collapsed = state === "collapsed";

  const connectDemo = async () => {
    const demo = wallets.find((wallet) => wallet.name === DEMO_WALLET_NAME);
    if (!demo) return;
    try {
      await connect(demo);
    } catch (error) {
      toast.error(t.wallet.couldNotConnect(demo.name), { description: describeError(error) });
    }
  };

  const getFunds = async () => {
    if (!address) return;
    setFunding(true);
    try {
      const result = await api.faucet(address);
      toast.success(t.faucet.usdcSent(formatUsd(result.usdc)), {
        action: { label: t.common.explorer, onClick: () => window.open(explorerTxUrl(result.signature), "_blank", "noopener") },
      });
      void queryClient.invalidateQueries({ queryKey: ["balances"] });
    } catch (error) {
      toast.error(t.faucet.nothingSent, {
        description: describeError(error),
        action: { label: t.shell.faucet, onClick: () => navigate.push("/faucet") },
      });
    } finally {
      setFunding(false);
    }
  };

  // Every step with what it asks for; the first one not done yet is the card's call to action.
  const items: StepItem[] = [
    {
      key: "wallet",
      done: Boolean(address),
      label: address ? c.walletDone : c.wallet,
      action: () =>
        address ? null : (
          <Button size="sm" loading={connecting} onClick={() => void connectDemo()}>
            {c.useDemo}
          </Button>
        ),
    },
    {
      key: "funds",
      done: usdc > 0n,
      label: usdc > 0n ? c.fundsDone(formatUsd(usdc)) : c.funds,
      action: (isNext) =>
        usdc > 0n || !address ? null : (
          <Button size="sm" variant={isNext ? "primary" : "secondary"} loading={funding} onClick={() => void getFunds()}>
            {c.getFunds}
          </Button>
        ),
    },
    ...onChainSteps.map((step): StepItem => {
      const signature = done?.[step] ?? null;
      return {
        key: step,
        done: signature !== null,
        label: c.steps[step],
        action: (isNext) =>
          signature ? (
            <a
              href={explorerTxUrl(signature)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[13px] font-medium text-muted underline decoration-white/25 underline-offset-4 hover:text-ink"
            >
              {c.viewTx}
              <ExternalLink className="size-3.5" aria-hidden />
            </a>
          ) : signature === "" ? null : isNext ? (
            <Link href={targets.data?.[step] ?? "/"} className={buttonClasses({ size: "sm" })}>
              {c.go}
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          ) : (
            <Link
              href={targets.data?.[step] ?? "/"}
              className="text-[13px] font-medium text-ink underline decoration-white/25 underline-offset-4 hover:decoration-white"
            >
              {c.go}
            </Link>
          ),
      };
    }),
  ];
  const nextIndex = items.findIndex((item) => !item.done);

  const controls = (
    <div className="-mr-2 flex shrink-0 items-center gap-0.5">
      <button
        type="button"
        onClick={() => writeState(STATE_KEY, collapsed ? "" : "collapsed")}
        aria-label={collapsed ? c.expand : c.collapse}
        aria-expanded={!collapsed}
        className={iconButtonClass}
      >
        {collapsed ? <ChevronDown className="size-4" aria-hidden /> : <ChevronUp className="size-4" aria-hidden />}
      </button>
      <button
        type="button"
        onClick={() => writeState(STATE_KEY, "closed")}
        aria-label={c.close}
        className={iconButtonClass}
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );

  // Six short segments: how far the visitor is, readable at a glance. In the collapsed row on a
  // phone the title leaves them a few pixels each, so there the count stands alone.
  const meter = (
    <div className="flex min-w-0 flex-1 items-center justify-end gap-3">
      <div className={clsx("flex flex-1 gap-1", collapsed && "max-sm:hidden")} aria-hidden>
        {items.map((item) => (
          <span
            key={item.key}
            className={clsx(
              "h-1 flex-1 rounded-full transition-colors duration-300",
              item.done ? "bg-green" : "bg-white/16",
            )}
          />
        ))}
      </div>
      <span className="nums shrink-0 text-[12px] text-muted">{c.progress(completed, total)}</span>
    </div>
  );

  if (collapsed) {
    return (
      <section
        aria-label={c.title}
        className="mt-4 flex items-center gap-4 rounded-2xl border border-line-strong bg-section py-2 pr-3 pl-4 lg:mt-6"
      >
        <h2 className="shrink-0 text-[14px] font-medium">{c.tour}</h2>
        {meter}
        {controls}
      </section>
    );
  }

  const next = nextIndex >= 0 ? items[nextIndex] : null;
  return (
    <section
      aria-label={c.title}
      className="mt-4 rounded-2xl border border-line-strong bg-section px-4 pt-3 pb-1 sm:px-5 lg:mt-6"
    >
      {/* A meter, then the next thing to do; every step on wide screens. */}
      <div className="flex items-center gap-4">
        <h2 className="shrink-0 text-[15px] font-medium">{c.tour}</h2>
        {meter}
        {controls}
      </div>

      {next ? (
        <div className="flex min-h-12 items-center gap-3 py-2 sm:hidden">
          <StepBadge number={nextIndex + 1} done={false} current />
          <span className="min-w-0 flex-1 text-[14px] font-medium">{next.label}</span>
          {next.action(true)}
        </div>
      ) : null}

      <ol
        className={clsx(
          "mt-1 grid-cols-2 gap-x-6 sm:grid",
          showAll ? "grid max-sm:grid-cols-1 max-sm:border-t max-sm:border-white/10" : "hidden",
        )}
      >
        {items.map((item, index) => (
          <li key={item.key} className="flex min-h-11 items-center gap-3 border-b border-white/8 py-1 sm:[&:nth-last-child(-n+2)]:border-b-0 max-sm:last:border-b-0">
            <StepBadge number={index + 1} done={item.done} current={index === nextIndex} />
            <span
              className={clsx(
                "min-w-0 flex-1 text-[13.5px] leading-snug",
                item.done ? "text-muted" : "font-medium",
              )}
            >
              {item.label}
              {item.done ? <span className="sr-only"> ✓</span> : null}
            </span>
            {item.action(index === nextIndex)}
          </li>
        ))}
      </ol>

      <button
        type="button"
        onClick={() => setShowAll((value) => !value)}
        aria-expanded={showAll}
        className="pressable -mx-1 mb-1 flex h-9 items-center gap-1 rounded-full px-1 text-[13px] font-medium text-muted hover:text-ink sm:hidden"
      >
        {showAll ? c.hideSteps : c.allSteps}
        {showAll ? <ChevronUp className="size-3.5" aria-hidden /> : <ChevronDown className="size-3.5" aria-hidden />}
      </button>
    </section>
  );
}

const KINDS = ["ask", "promise", "auction"] as const;

type StepItem = {
  key: string;
  done: boolean;
  label: string;
  /** What the step offers; `isNext` makes it the card's one filled button. */
  action: (isNext: boolean) => ReactNode;
};

function StepBadge({ number, done, current }: { number: number; done: boolean; current: boolean }) {
  return (
    <span
      className={clsx(
        "flex size-6 shrink-0 items-center justify-center rounded-full",
        done
          ? "bg-green text-black"
          : current
            ? "nums border border-white text-[12px] text-ink"
            : "nums border border-line-strong text-[12px] text-muted",
      )}
      aria-hidden
    >
      {done ? <Check className="size-3.5" /> : number}
    </span>
  );
}
