"use client";

import { useConnect } from "@solana/kit-plugin-wallet/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, ChevronDown, ChevronUp, ExternalLink, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { AppLink as Link, useAppNavigate } from "@/components/ui/sensitive";
import { api } from "@/lib/client/api";
import { DEMO_WALLET_NAME } from "@/lib/client/demo-wallet";
import { describeError } from "@/lib/client/errors";
import { formatUsd } from "@/lib/client/format";
import { useBalances, useWallet } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import { useStreamer } from "@/lib/client/streamer";
import { ONBOARDING_STEPS } from "@/lib/shared/onboarding";
import { explorerTxUrl, IS_TEST_NETWORK } from "@/lib/solana/deployment";

/**
 * "open", "collapsed" or "closed"; kept in this browser only. With nothing saved the card is
 * folded to its one-line form (the progress and the next step with its button), so the feed
 * starts on the first screen; the whole list is one tap away.
 */
const STATE_KEY = "vouch.try-card";
/** Set once the demo wallet was connected for a first visit, so it never happens twice. */
const AUTOCONNECT_KEY = "vouch.try-autoconnected";
const listeners = new Set<() => void>();

function readState(): string {
  let saved: string | null = null;
  try {
    saved = window.localStorage.getItem(STATE_KEY);
  } catch {
    // Without storage the defaults apply.
  }
  return saved || "collapsed";
}

function writeState(value: string): void {
  try {
    if (value) window.localStorage.setItem(STATE_KEY, value);
    else window.localStorage.removeItem(STATE_KEY);
  } catch {
    // Without storage the choice lasts until the page reloads.
  }
  listeners.forEach((listener) => listener());
}

function useCardState(): string {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    readState,
    // The server and the first render agree on "closed": the card appears after hydration.
    () => "closed",
  );
}

/**
 * The first thing a new visitor sees on the feed: try the whole product in half a minute. The
 * demo wallet is one tap, test money another, and then four things to do, each checked off by
 * itself when its transaction is confirmed on-chain, with a link to that transaction.
 */
export function TryCard() {
  const t = useT();
  const c = t.tryCard;
  const state = useCardState();
  const streamer = useStreamer();
  const { client, address, wallets, ready } = useWallet();
  const { dispatchAsync: connect, isRunning: connecting } = useConnect(client);
  const balances = useBalances(address);
  const queryClient = useQueryClient();
  const navigate = useAppNavigate();
  const [funding, setFunding] = useState(false);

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
  const onChainDone = ONBOARDING_STEPS.filter((step) => done && done[step] !== null).length;
  const total = ONBOARDING_STEPS.length + 2;
  const completed = (address ? 1 : 0) + (usdc > 0n ? 1 : 0) + onChainDone;
  if (completed === total) return null;
  const collapsed = state === "collapsed";
  // The first step still to do, for the folded card: its words and its one action.
  const nextOnChain = ONBOARDING_STEPS.find((step) => !done || done[step] === null);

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

  const nextStep = !address
    ? {
        label: c.wallet,
        action: (
          <Button size="sm" loading={connecting} onClick={() => void connectDemo()}>
            {c.useDemo}
          </Button>
        ),
      }
    : usdc === 0n
      ? {
          label: c.funds,
          action: (
            <Button size="sm" variant="secondary" loading={funding} onClick={() => void getFunds()}>
              {c.getFunds}
            </Button>
          ),
        }
      : nextOnChain
        ? {
            label: c.steps[nextOnChain],
            action: (
              <Link
                href={targets.data?.[nextOnChain] ?? "/"}
                className="pressable inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-line-strong px-4 text-[13px] font-medium text-ink transition-colors duration-200 hover:border-white/50"
              >
                {c.go}
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            ),
          }
        : null;

  return (
    <section
      aria-label={c.title}
      className="relative mt-4 overflow-hidden rounded-2xl border border-line-strong bg-section lg:mt-5"
    >
      {/* The one gradient of this card: a hairline along its top edge. */}
      <div className="bg-gradient-brand absolute inset-x-0 top-0 h-px" aria-hidden />
      <div className="flex items-start justify-between gap-3 px-4 pt-4 sm:px-5">
        <div className="min-w-0">
          <h2 className="display text-[18px] sm:text-[22px]">{c.title}</h2>
          {collapsed ? null : <p className="mt-1 text-[13px] leading-snug text-muted">{c.body}</p>}
        </div>
        <div className="-mt-1 -mr-2 flex shrink-0 items-center gap-0.5">
          <span className="nums mr-1 text-[12px] text-muted">{c.progress(completed, total)}</span>
          <button
            type="button"
            onClick={() => writeState(collapsed ? "open" : "collapsed")}
            aria-label={collapsed ? c.expand : c.collapse}
            aria-expanded={!collapsed}
            className="pressable flex size-8 items-center justify-center rounded-md text-muted hover:bg-white/6 hover:text-ink"
          >
            {collapsed ? <ChevronDown className="size-4" aria-hidden /> : <ChevronUp className="size-4" aria-hidden />}
          </button>
          <button
            type="button"
            onClick={() => writeState("closed")}
            aria-label={c.close}
            className="pressable flex size-8 items-center justify-center rounded-md text-muted hover:bg-white/6 hover:text-ink"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      </div>

      {collapsed ? (
        <div className="px-4 pt-3 pb-4 sm:px-5">
          {/* One segment per step, green when it is done: the colour of state. */}
          <div className="flex gap-1" aria-hidden>
            {Array.from({ length: total }, (_, index) => (
              <span
                key={index}
                className={index < completed ? "h-1 flex-1 rounded-full bg-green" : "h-1 flex-1 rounded-full bg-white/12"}
              />
            ))}
          </div>
          {nextStep ? (
            <div className="mt-3 flex min-h-9 items-center gap-3">
              <p className="min-w-0 flex-1 text-[14px] leading-snug">
                <span className="text-muted">{c.next}: </span>
                <span className="font-medium">{nextStep.label}</span>
              </p>
              {nextStep.action}
            </div>
          ) : null}
        </div>
      ) : (
        <ol className="mt-3 border-t border-line px-4 sm:px-5">
          <Step number={1} done={Boolean(address)} label={address ? c.walletDone : c.wallet}>
            {address ? null : (
              <Button size="sm" loading={connecting} onClick={() => void connectDemo()}>
                {c.useDemo}
              </Button>
            )}
          </Step>
          <Step
            number={2}
            done={usdc > 0n}
            label={usdc > 0n ? c.fundsDone(formatUsd(usdc)) : c.funds}
          >
            {usdc > 0n || !address ? null : (
              <Button size="sm" variant="secondary" loading={funding} onClick={() => void getFunds()}>
                {c.getFunds}
              </Button>
            )}
          </Step>
          {ONBOARDING_STEPS.map((step, index) => {
            const signature = done?.[step] ?? null;
            return (
              <Step key={step} number={index + 3} done={signature !== null} label={c.steps[step]}>
                {signature ? (
                  <a
                    href={explorerTxUrl(signature)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[13px] font-medium text-muted underline decoration-white/25 underline-offset-4 hover:text-ink"
                  >
                    {c.viewTx}
                    <ExternalLink className="size-3.5" aria-hidden />
                  </a>
                ) : signature === "" ? null : (
                  <Link
                    href={targets.data?.[step] ?? "/"}
                    className="text-[13px] font-medium text-ink underline decoration-white/25 underline-offset-4 hover:decoration-white"
                  >
                    {c.go}
                  </Link>
                )}
              </Step>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function Step({
  number,
  done,
  label,
  children,
}: {
  number: number;
  done: boolean;
  label: string;
  children?: ReactNode;
}) {
  return (
    <li className="flex min-h-12 items-center gap-3 border-b border-line py-2 last:border-b-0">
      <span
        className={
          done
            ? "flex size-6 shrink-0 items-center justify-center rounded-full bg-green text-black"
            : "nums flex size-6 shrink-0 items-center justify-center rounded-full border border-line-strong text-[12px] text-muted"
        }
        aria-hidden
      >
        {done ? <Check className="size-3.5" /> : number}
      </span>
      <span className={done ? "min-w-0 flex-1 text-[14px] text-muted" : "min-w-0 flex-1 text-[14px] font-medium"}>
        {label}
        {done ? <span className="sr-only"> ✓</span> : null}
      </span>
      {children}
    </li>
  );
}
