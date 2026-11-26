"use client";

import { address as toAddress } from "@solana/kit";
import { useQuery } from "@tanstack/react-query";
import { clsx } from "clsx";
import { BadgeCheck, Plus, TriangleAlert } from "lucide-react";
import { type CSSProperties, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { AddressPill, ExplorerLink, inputClass } from "@/components/ui/misc";
import { api } from "@/lib/client/api";
import { formatDateTime, formatUsd } from "@/lib/client/format";
import { useNow, useTx } from "@/lib/client/hooks";
import { acceptsMoney } from "@/lib/client/posts";
import { fromHex } from "@/lib/shared/content";
import type { PostDto } from "@/lib/shared/types";
import { addOption, settleAuction, spinWheel } from "@/lib/solana/actions";
import {
  backedOptions,
  eliminationWeight,
  NO_WINNER,
  settleElimination,
  settleInstant,
  settleTop,
} from "@/lib/solana/wheel";

import { sliceColor, Wheel, type WheelOption, type WheelStage } from "./wheel";

/** Seconds after which an unanswered randomness request may be repeated (program constant). */
const SPIN_RETRY_SECS = 150;
/** Seconds after the first request at which an unanswered spin opens refunds (program constant). */
const AUCTION_GRACE_SECS = 7 * 24 * 60 * 60;

const MODE_COPY = {
  wheelElimination: {
    name: "Elimination wheel",
    open: "Every round one option is knocked out. A bigger slice means a bigger chance to go, and more money makes a slice smaller. The last option standing wins.",
  },
  wheelInstant: {
    name: "Single spin",
    open: "One spin decides. Each option's slice is its share of the pot.",
  },
  topWins: {
    name: "Top option wins",
    open: "No wheel here: when the creator closes the auction, the option with the most money wins.",
  },
} as const;

type Props = {
  post: PostDto;
  isCreator: boolean;
  /** Opens the contribution sheet with an option preselected. */
  onBack: (optionIndex: number) => void;
};

export function AuctionPanel({ post, isCreator, onBack }: Props) {
  const auction = post.auction!;
  const tx = useTx();
  const now = useNow();
  const [newOption, setNewOption] = useState("");
  const [wheelStage, setWheelStage] = useState<WheelStage | null>(null);

  const options = useMemo<WheelOption[]>(
    () => auction.options.map((option) => ({ label: option.label, amount: BigInt(option.amount) })),
    [auction.options],
  );
  const amounts = useMemo(() => options.map((option) => option.amount), [options]);
  const backed = backedOptions(amounts);
  const settled = auction.winnerIndex !== NO_WINNER;
  const usesWheel = auction.mode !== "topWins";
  const hasRandomness = settled && /[1-9a-f]/.test(auction.randomness);
  const randomness = useMemo(() => fromHex(auction.randomness), [auction.randomness]);
  const open = acceptsMoney(post, now || undefined);
  const invalidate = [["post", post.address], ["feed"]];

  // While the wheel replays the rounds, the list and the verdict follow it instead of
  // giving the ending away: only rounds that already landed count as revealed.
  const revealing = wheelStage?.name === "spinning" || wheelStage?.name === "landed";
  const revealedRounds =
    wheelStage?.name === "spinning"
      ? wheelStage.round
      : wheelStage?.name === "landed"
        ? wheelStage.round + 1
        : Number.POSITIVE_INFINITY;

  // Recompute the result locally and compare it with what the program stored.
  const verification = useMemo(() => {
    if (!settled) return null;
    const local = !hasRandomness
      ? settleTop(amounts)
      : auction.mode === "wheelInstant"
        ? settleInstant(amounts, randomness)
        : settleElimination(amounts, randomness);
    const matches =
      local.winnerIndex === auction.winnerIndex &&
      JSON.stringify(local.eliminationOrder) === JSON.stringify(auction.eliminationOrder);
    return { local, matches };
  }, [settled, hasRandomness, amounts, auction, randomness]);

  // The oracle's callback is the last successful transaction on the auction account.
  const history = useQuery({
    queryKey: ["history", post.address, "auction", auction.settledTs],
    queryFn: () => api.history(post.address, "auction"),
    enabled: hasRandomness,
    staleTime: 60_000,
  });
  const callbackTx = history.data?.transactions.find((entry) => !entry.failed)?.signature;

  // Chance shown next to each option while the auction is open, as text: a backed option
  // always has some chance, so a share that rounds to zero reads "under 0.1%", never "0%".
  const chances = useMemo(() => {
    const weights = amounts.map((amount) =>
      amount === 0n ? 0n : auction.mode === "wheelInstant" ? amount : eliminationWeight(amount),
    );
    const total = weights.reduce((sum, weight) => sum + weight, 0n);
    return weights.map((weight) => {
      if (total === 0n || weight === 0n) return "0%";
      // Rounded to the nearest tenth, so the shares of a wheel add up to 100%.
      const tenths = Number((weight * 2000n + total) / (2n * total));
      return tenths === 0 ? "Under 0.1%" : `${tenths / 10}%`;
    });
  }, [amounts, auction.mode]);

  const backedOrder = useMemo(
    () => amounts.map((amount, index) => ({ amount, index })).filter((entry) => entry.amount > 0n),
    [amounts],
  );
  const colorOf = (index: number) =>
    sliceColor(
      Math.max(
        backedOrder.findIndex((entry) => entry.index === index),
        0,
      ),
      backedOrder.length,
    );

  const spin = () =>
    tx.send((signer) => spinWheel(signer, toAddress(post.address)), {
      pending: "Requesting randomness…",
      success: "Wheel is spinning",
      successDescription: "The VRF oracle answers in a few seconds",
      invalidate,
    });
  const settle = () =>
    tx.send((signer) => settleAuction(signer, toAddress(post.address)), {
      pending: "Closing the auction…",
      success: "Auction settled",
      invalidate,
    });
  const add = async () => {
    const label = newOption.trim();
    if (!label) return;
    const signature = await tx.send((signer) => addOption(signer, toAddress(post.address), label), {
      pending: "Adding option…",
      success: `"${label}" added`,
      invalidate,
    });
    if (signature) setNewOption("");
  };

  const waiting = post.status === "spinning";
  // The wait counts from the latest request; the refund clock from the first one.
  const lastRequestTs = Math.max(post.lastSpinTs, post.spinRequestedTs);
  const canRetry = waiting && now > 0 && now >= lastRequestTs + SPIN_RETRY_SECS;
  const pastDeadline = now > 0 && now >= post.deadlineTs;

  return (
    <section aria-label="Wheel auction" className="border border-line bg-section">
      <div className="grid grid-cols-1 gap-8 p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:p-6">
        {usesWheel ? (
          <Wheel
            options={options}
            mode={auction.mode}
            phase={settled ? "settled" : waiting ? "waiting" : "open"}
            randomness={hasRandomness ? randomness : undefined}
            onStageChange={setWheelStage}
          />
        ) : null}

        <div className={clsx("min-w-0", !usesWheel && "md:col-span-2")}>
          <h2 className="display text-2xl">{MODE_COPY[auction.mode].name}</h2>
          <p className="mt-2 text-[14px] leading-relaxed text-muted">
            {settled
              ? usesWheel
                ? revealing
                  ? auction.mode === "wheelInstant"
                    ? "The result is already on-chain. The wheel is replaying where it landed."
                    : "The result is already on-chain. The wheel is replaying it round by round."
                  : "The wheel has stopped. The result below was derived on-chain from verifiable randomness."
                : "The auction is closed. The option with the most money won."
              : waiting
                ? "The auction is frozen. The VRF oracle is delivering randomness straight to the program."
                : MODE_COPY[auction.mode].open}
          </p>

          <ul className="mt-5 flex flex-col">
            {auction.options.map((option, index) => {
              const amount = amounts[index]!;
              const color = colorOf(index);
              const outRound = auction.eliminationOrder.indexOf(index);
              const isWinner = settled && !revealing && auction.winnerIndex === index;
              const isOut =
                settled &&
                amount > 0n &&
                (revealing
                  ? auction.mode === "wheelElimination" && outRound >= 0 && outRound < revealedRounds
                  : !isWinner);
              return (
                <li
                  key={option.label}
                  className={clsx(
                    "flex items-center gap-3 border-t border-line py-3 first:border-t-0",
                    isOut && "opacity-55",
                  )}
                >
                  <span
                    className="slant h-7 w-5 shrink-0"
                    style={
                      {
                        background: amount > 0n ? color.fill : "rgb(255 255 255 / 0.15)",
                        "--slant-h": "1.75rem",
                      } as CSSProperties
                    }
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1">
                    {/* A label is at most 32 bytes: two lines always hold it in full. */}
                    <span
                      className={clsx(
                        "line-clamp-2 leading-snug font-semibold wrap-anywhere",
                        isOut && "line-through",
                      )}
                    >
                      {option.label}
                    </span>
                    <span className="block text-[12px] text-muted">
                      {isWinner
                        ? "Winner"
                        : settled && revealing && !isOut
                          ? amount === 0n
                            ? "Not backed"
                            : "Still on the wheel"
                          : settled
                          ? amount === 0n
                            ? "Not backed"
                            : outRound >= 0
                              ? `Out in round ${outRound + 1}`
                              : "Did not win"
                          : amount === 0n
                            ? "Not on the wheel yet"
                            : auction.mode === "wheelElimination"
                              ? `${chances[index]} risk in round 1`
                              : auction.mode === "wheelInstant"
                                ? `${chances[index]} chance to win`
                                : `${option.backers} ${option.backers === 1 ? "contribution" : "contributions"}`}
                    </span>
                  </span>
                  <span className="stat shrink-0 text-lg">{formatUsd(amount, { compact: true })}</span>
                  {open && !isCreator ? (
                    <Button size="sm" variant="secondary" onClick={() => onBack(index)}>
                      Back
                    </Button>
                  ) : null}
                </li>
              );
            })}
            {auction.options.length === 0 ? (
              <li className="py-3 text-[14px] text-muted">No options yet. Be the first to add one.</li>
            ) : null}
          </ul>

          {open && !isCreator && auction.allowViewerOptions && auction.options.length < 16 ? (
            <Button
              variant="ghost"
              size="sm"
              className="mt-1 -ml-4"
              icon={<Plus className="size-4" aria-hidden />}
              onClick={() => onBack(-1)}
            >
              Add your own option from {formatUsd(auction.newOptionMin)}
            </Button>
          ) : null}

          {isCreator && post.status === "active" ? (
            <div className="mt-5 border-t border-line pt-5">
              {open && auction.options.length < 16 ? (
                <form
                  className="mb-5 flex gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void add();
                  }}
                >
                  <input
                    value={newOption}
                    onChange={(event) => setNewOption(event.target.value)}
                    maxLength={32}
                    placeholder="Another option"
                    aria-label="New option"
                    className={inputClass}
                  />
                  <Button type="submit" variant="secondary" disabled={!newOption.trim() || tx.pending}>
                    Add
                  </Button>
                </form>
              ) : null}

              {usesWheel && backed >= 2 ? (
                <>
                  <Button size="lg" loading={tx.pending} onClick={spin}>
                    Spin the wheel
                  </Button>
                  <p className="mt-3 text-[13px] leading-snug text-muted">
                    One transaction. It freezes the auction and asks the VRF oracle for randomness
                    (fee 0.0005 SOL). The oracle then settles the result on-chain; nobody, including
                    you, can change or redo it.
                  </p>
                </>
              ) : backed >= 1 && (!usesWheel || backed === 1) ? (
                <>
                  <Button size="lg" loading={tx.pending} onClick={settle}>
                    Close and settle
                  </Button>
                  <p className="mt-3 text-[13px] leading-snug text-muted">
                    {usesWheel
                      ? "Only one option has backing, so it wins without a spin."
                      : "The option with the most money wins. Ties go to the earlier option."}
                  </p>
                </>
              ) : (
                <p className="text-[14px] text-muted">
                  {pastDeadline
                    ? "Backing is closed and nothing was backed. Cancel the auction to finish it."
                    : "The wheel needs at least two backed options before it can spin."}
                </p>
              )}
            </div>
          ) : null}

          {waiting ? (
            <div className="mt-5 border-t border-line pt-5">
              <p className="text-[14px] font-semibold">Waiting for the oracle…</p>
              {canRetry && isCreator ? (
                <div className="mt-3">
                  <Button variant="secondary" loading={tx.pending} onClick={spin}>
                    Ask again
                  </Button>
                  <p className="mt-2 text-[13px] text-muted">
                    The last request expired without an answer. A new one costs another 0.0005 SOL.
                  </p>
                </div>
              ) : null}
              {canRetry ? (
                <p className="mt-3 text-[13px] leading-snug text-muted">
                  If no answer ever arrives, backers can take their money back from{" "}
                  {formatDateTime(post.spinRequestedTs + AUCTION_GRACE_SECS)}. Asking again does not
                  move that date.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {settled && verification && !revealing ? (
        <div className="border-t border-line p-5 md:p-6">
          <div className="flex items-start gap-3">
            {verification.matches ? (
              <BadgeCheck className="mt-0.5 size-6 shrink-0 text-green" aria-hidden />
            ) : (
              <TriangleAlert className="mt-0.5 size-6 shrink-0 text-danger" aria-hidden />
            )}
            <div className="min-w-0">
              <h3 className="font-bold">
                {verification.matches
                  ? hasRandomness
                    ? "Provably fair: verified in your browser"
                    : "Verified in your browser"
                  : "The stored result does not match a local recomputation"}
              </h3>
              <p className="mt-1 max-w-2xl text-[14px] leading-relaxed text-muted">
                {hasRandomness
                  ? `This page took the amounts and the randomness stored in the auction account and ran the same math as the program. It got the same ${
                      auction.mode === "wheelInstant" ? "landing point" : "knock-out order"
                    } and the same winner. The animation above is a replay of that result, not a simulation.`
                  : "The winner is simply the option with the largest amount in the auction account."}
              </p>
            </div>
          </div>

          {hasRandomness ? (
            <dl className="mt-5 grid grid-cols-1 gap-4 text-[13px] sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-muted">Randomness (VRF output)</dt>
                <dd className="mt-1 font-mono break-all text-ink">{auction.randomness}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted">Delivered by the oracle in</dt>
                <dd className="mt-1">
                  {callbackTx ? (
                    <AddressPill value={callbackTx} kind="tx" />
                  ) : (
                    <ExplorerLink value={history.data?.account ?? post.address}>
                      Auction account history
                    </ExplorerLink>
                  )}
                </dd>
              </div>
            </dl>
          ) : null}

          {hasRandomness && verification.local.rounds.length > 0 ? (
            <details className="mt-5">
              <summary className="cursor-pointer text-[13px] font-semibold underline decoration-white/30 underline-offset-4">
                Show every draw
              </summary>
              <p className="mt-3 text-[13px] leading-relaxed text-muted">
                Round <span className="font-mono">n</span> takes the first 16 bytes of{" "}
                <span className="font-mono">sha256(randomness ‖ n)</span> as a little-endian number,
                modulo the total weight of the options still on the wheel.
              </p>
              <ol className="mt-3 flex flex-col gap-1 font-mono text-[12px] text-muted">
                {verification.local.rounds.map((round) => (
                  <li key={round.round} className="break-all">
                    <span className="text-ink">#{round.round + 1}</span> draw {round.target.toString()} of{" "}
                    {round.totalWeight.toString()} →{" "}
                    <span className="text-ink">{auction.options[round.picked]?.label}</span>
                  </li>
                ))}
              </ol>
            </details>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
