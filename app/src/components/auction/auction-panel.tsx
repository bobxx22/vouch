"use client";

import { address as toAddress } from "@solana/kit";
import { useQuery } from "@tanstack/react-query";
import { clsx } from "clsx";
import { BadgeCheck, Plus, TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { AddressPill, ExplorerLink, inputClass } from "@/components/ui/misc";
import { SafeText } from "@/components/ui/sensitive";
import { api } from "@/lib/client/api";
import { formatDateTime, formatNumber, formatUsd } from "@/lib/client/format";
import { useNow, useTx } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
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

type Props = {
  post: PostDto;
  isCreator: boolean;
  /** Opens the contribution sheet with an option preselected. */
  onBack: (optionIndex: number) => void;
};

export function AuctionPanel({ post, isCreator, onBack }: Props) {
  const auction = post.auction!;
  const tx = useTx();
  const t = useT();
  const a = t.auction;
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
      return tenths === 0 ? a.under : `${formatNumber(tenths / 10, 1)}%`;
    });
  }, [amounts, auction.mode, a]);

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
      pending: a.requesting,
      success: a.spinning,
      successDescription: a.oracleAnswers,
      invalidate,
    });
  const settle = () =>
    tx.send((signer) => settleAuction(signer, toAddress(post.address)), {
      pending: a.closing,
      success: a.settled,
      invalidate,
    });
  const add = async () => {
    const label = newOption.trim();
    if (!label) return;
    const signature = await tx.send((signer) => addOption(signer, toAddress(post.address), label), {
      pending: a.addingOption,
      success: a.optionAdded(label),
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
    <section aria-label={a.aria} className="overflow-hidden rounded-2xl border border-line bg-section">
      <div className="grid grid-cols-1 gap-8 p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-10 md:p-7">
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
          <h2 className="display text-[26px]">{a.modes[auction.mode].name}</h2>
          <p className="mt-2 text-[14px] leading-relaxed text-muted">
            {settled
              ? usesWheel
                ? revealing
                  ? auction.mode === "wheelInstant"
                    ? a.replayingInstant
                    : a.replayingRounds
                  : a.stopped
                : a.closedTop
              : waiting
                ? a.frozen
                : a.modes[auction.mode].open}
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
                    // The name keeps a readable width; when the amount and the button do not
                    // fit next to it (narrow phones, longer languages) they move to a second
                    // line instead of squeezing the name to nothing.
                    "flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line py-3 first:border-t-0",
                    isOut && "opacity-55",
                  )}
                >
                  {/* The option's colour on the wheel, as a key. */}
                  <span
                    className="h-8 w-1 shrink-0 rounded-full"
                    style={{ background: amount > 0n ? color.fill : "rgb(255 255 255 / 0.15)" }}
                    aria-hidden
                  />
                  <span className="min-w-[8.5rem] flex-1">
                    {/* A label is at most 32 bytes: two lines always hold it in full. */}
                    <span
                      className={clsx(
                        "line-clamp-2 leading-snug font-medium wrap-anywhere",
                        isOut && "line-through",
                      )}
                    >
                      <SafeText text={option.label} />
                    </span>
                    <span className={clsx("mt-0.5 block text-[12px]", isWinner ? "text-green" : "text-muted")}>
                      {isWinner
                        ? a.winner
                        : settled && revealing && !isOut
                          ? amount === 0n
                            ? a.notBacked
                            : a.stillOn
                          : settled
                            ? amount === 0n
                              ? a.notBacked
                              : outRound >= 0
                                ? a.outInRound(outRound + 1)
                                : a.didNotWin
                            : amount === 0n
                              ? a.notOnWheel
                              : auction.mode === "wheelElimination"
                                ? a.riskRoundOne(chances[index]!)
                                : auction.mode === "wheelInstant"
                                  ? a.chanceToWin(chances[index]!)
                                  : a.contributions(option.backers)}
                    </span>
                  </span>
                  {/* One group, so the amount and its button stay together when they wrap. */}
                  <span className="ml-auto flex shrink-0 items-center gap-3">
                    <span className="stat text-lg">{formatUsd(amount, { compact: true })}</span>
                    {open && !isCreator ? (
                      <Button size="sm" variant="secondary" onClick={() => onBack(index)}>
                        {a.back}
                      </Button>
                    ) : null}
                  </span>
                </li>
              );
            })}
            {auction.options.length === 0 ? (
              <li className="py-3 text-[14px] text-muted">{a.noOptions}</li>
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
              {a.addOwnFrom(formatUsd(auction.newOptionMin))}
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
                    placeholder={a.anotherOption}
                    aria-label={a.newOptionAria}
                    className={inputClass}
                  />
                  <Button type="submit" variant="secondary" disabled={!newOption.trim() || tx.pending}>
                    {a.add}
                  </Button>
                </form>
              ) : null}

              {usesWheel && backed >= 2 ? (
                <>
                  {/* The one button that wears the gradient: the moment the wheel starts. */}
                  <Button size="lg" variant="gradient" loading={tx.pending} onClick={spin}>
                    {a.spin}
                  </Button>
                  <p className="mt-3 text-[13px] leading-snug text-muted">{a.spinNote}</p>
                </>
              ) : backed >= 1 && (!usesWheel || backed === 1) ? (
                <>
                  <Button size="lg" loading={tx.pending} onClick={settle}>
                    {a.settle}
                  </Button>
                  <p className="mt-3 text-[13px] leading-snug text-muted">
                    {usesWheel ? a.settleOne : a.settleTop}
                  </p>
                </>
              ) : (
                <p className="text-[14px] text-muted">
                  {pastDeadline ? a.nothingBacked : a.needTwo}
                </p>
              )}
            </div>
          ) : null}

          {waiting ? (
            <div className="mt-5 border-t border-line pt-5">
              <p className="text-[14px] font-medium">{a.waiting}</p>
              {canRetry && isCreator ? (
                <div className="mt-3">
                  <Button variant="secondary" loading={tx.pending} onClick={spin}>
                    {a.askAgain}
                  </Button>
                  <p className="mt-2 text-[13px] text-muted">{a.askAgainNote}</p>
                </div>
              ) : null}
              {canRetry ? (
                <p className="mt-3 text-[13px] leading-snug text-muted">
                  {a.refundFrom(formatDateTime(post.spinRequestedTs + AUCTION_GRACE_SECS))}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {settled && verification && !revealing ? (
        <div className="border-t border-line p-5 md:p-7">
          <div className="flex items-start gap-3">
            {verification.matches ? (
              <BadgeCheck className="mt-0.5 size-5 shrink-0 text-green" aria-hidden />
            ) : (
              <TriangleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
            )}
            <div className="min-w-0">
              <h3 className="text-[17px] font-medium">
                {verification.matches
                  ? hasRandomness
                    ? a.fairTitle
                    : a.verifiedTitle
                  : a.mismatchTitle}
              </h3>
              <p className="mt-1 max-w-2xl text-[14px] leading-relaxed text-muted">
                {hasRandomness ? a.fairBody(auction.mode === "wheelInstant") : a.topBody}
              </p>
            </div>
          </div>

          {hasRandomness ? (
            <dl className="mt-6 grid grid-cols-1 gap-5 text-[13px] sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="eyebrow text-faint">{a.randomness}</dt>
                <dd className="mt-2 font-mono break-all text-ink/90">{auction.randomness}</dd>
              </div>
              <div className="min-w-0">
                <dt className="eyebrow text-faint">{a.deliveredIn}</dt>
                <dd className="mt-1">
                  {callbackTx ? (
                    <AddressPill value={callbackTx} kind="tx" />
                  ) : (
                    <ExplorerLink value={history.data?.account ?? post.address}>
                      {a.history}
                    </ExplorerLink>
                  )}
                </dd>
              </div>
            </dl>
          ) : null}

          {hasRandomness && verification.local.rounds.length > 0 ? (
            <details className="mt-5">
              <summary className="w-fit cursor-pointer rounded-sm text-[13px] font-medium underline decoration-line-strong underline-offset-4 hover:decoration-white">
                {a.showDraws}
              </summary>
              <p className="mt-3 text-[13px] leading-relaxed text-muted">
                {a.drawsBody(
                  <span className="font-mono">n</span>,
                  <span className="font-mono">sha256(randomness ‖ n)</span>,
                )}
              </p>
              <ol className="mt-3 flex flex-col gap-1 font-mono text-[12px] text-muted">
                {verification.local.rounds.map((round) => (
                  <li key={round.round} className="break-all">
                    <span className="text-ink">#{round.round + 1}</span>{" "}
                    {a.draw(round.target.toString(), round.totalWeight.toString())}{" "}
                    <span className="text-ink">
                      <SafeText text={auction.options[round.picked]?.label ?? ""} />
                    </span>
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
