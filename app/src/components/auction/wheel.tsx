"use client";

import { clsx } from "clsx";
import { animate, motion, useMotionValue } from "motion/react";
import { FastForward, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useId, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { ShaderBackdrop } from "@/components/ui/shader-backdrop";
import { useT } from "@/lib/client/i18n";
import { setPref, usePrefs, useReduceMotion } from "@/lib/client/prefs";
import { wheelSound } from "@/lib/client/sound";
import type { AuctionModeName } from "@/lib/shared/types";
import {
  backedOptions,
  eliminationWeight,
  NO_WINNER,
  settleElimination,
  settleInstant,
  type WheelCandidate,
  type WheelOutcome,
} from "@/lib/solana/wheel";

/**
 * The wheel.
 *
 * It never decides anything. Every spin lands on an angle computed from the VRF output stored
 * in the auction account (`target / totalWeight` of the round), so the animation is a replay
 * of what the program already settled on-chain, and anyone can recompute it.
 *
 * Motion notes: only `transform: rotate` moves (one composited layer); the spin is a single
 * strong ease-out so most of the travel happens early and the last turn crawls; slices are
 * swapped between rounds under a short fade instead of morphing SVG paths; the whole sequence
 * can be skipped at any time, and with reduced motion it is replaced by the final state.
 *
 * Sound follows the motion: a tick when a slice edge passes the pointer, a thud when the wheel
 * stops, a chord for the winner. It is tied to the same motion value as the picture, so the
 * two cannot drift apart, and it can be muted next to the wheel or in Settings.
 */

/** Ticks closer together than this blur into a buzz while the wheel is at full speed. */
const MIN_TICK_GAP_MS = 45;

const SIZE = 440;
const CENTER = SIZE / 2;
const RADIUS = SIZE / 2 - 10;
const HUB_RADIUS = 62;

/**
 * Font size of the winner's name inside the hub: as large as its longest word allows, so a
 * name like "TypeScript" stays on one line instead of breaking in the middle. A character of
 * the display face is about 0.64em wide; `cqw` is a hundredth of the hub's width.
 */
function hubLabelSize(label: string): string {
  const longestWord = Math.max(...label.split(/\s+/).map((word) => word.length), 1);
  return `clamp(10px, ${(145 / longestWord).toFixed(1)}cqw, 17px)`;
}

/** easeOutQuint: fast start, long crawl into the landing angle. */
const SPIN_EASE = [0.23, 1, 0.32, 1] as const;

export type WheelOption = { label: string; amount: bigint };

export type WheelStage =
  | { name: "open" }
  | { name: "waiting" }
  | { name: "spinning"; round: number }
  | { name: "landed"; round: number }
  | { name: "done" };

/** Progress of the reveal once the result is on-chain. */
type RevealStage =
  | { name: "pending" }
  | { name: "spinning"; round: number }
  | { name: "landed"; round: number }
  | { name: "done" };

type WheelProps = {
  options: WheelOption[];
  mode: AuctionModeName;
  /** `open`: still taking contributions. `waiting`: randomness requested. `settled`: result is on-chain. */
  phase: "open" | "waiting" | "settled";
  /** VRF output from the auction account, once settled. */
  randomness?: Uint8Array;
  /** Reports what the wheel is showing, so the page can reveal the result in step with it. */
  onStageChange?: (stage: WheelStage) => void;
  className?: string;
};

/**
 * Colour of an option on the wheel: a step on the brand gradient, stable across rounds. The
 * steps are mixed the way the gradient itself is drawn everywhere else (in sRGB), so the
 * middle of the wheel is the gradient's own steel blue rather than the neon blue and cyan a
 * hue-based mix swings through.
 */
export function sliceColor(position: number, count: number): { fill: string; ink: string } {
  const t = count <= 1 ? 1 : position / (count - 1);
  return {
    fill: `color-mix(in srgb, #9945ff ${Math.round((1 - t) * 100)}%, #14f195)`,
    ink: t < 0.55 ? "#ffffff" : "#04120b",
  };
}

function polar(angle: number, radius: number): [number, number] {
  const radians = (angle * Math.PI) / 180;
  return [CENTER + radius * Math.sin(radians), CENTER - radius * Math.cos(radians)];
}

function slicePath(from: number, to: number): string {
  const [x0, y0] = polar(from, RADIUS);
  const [x1, y1] = polar(to, RADIUS);
  const large = to - from > 180 ? 1 : 0;
  return `M ${CENTER} ${CENTER} L ${x0} ${y0} A ${RADIUS} ${RADIUS} 0 ${large} 1 ${x1} ${y1} Z`;
}

/** Rotation that puts the pointer on `target / total` of the wheel, after some full turns. */
function landingRotation(current: number, target: bigint, total: bigint, turns: number): number {
  const theta = Number((target * 3_600_000n) / total) / 10_000;
  const delta = (((-theta - current) % 360) + 360) % 360;
  return current + turns * 360 + delta;
}

function truncate(label: string, max: number): string {
  return label.length > max ? `${label.slice(0, max - 1)}…` : label;
}

/** Candidates on the wheel before any spin (what the wheel shows while the auction is open). */
function openingCandidates(options: WheelOption[], mode: AuctionModeName): WheelCandidate[] {
  return options
    .map((option, index) => ({
      index,
      amount: option.amount,
      weight: mode === "wheelInstant" ? option.amount : eliminationWeight(option.amount),
    }))
    .filter((candidate) => candidate.amount > 0n)
    .map(({ index, weight }) => ({ index, weight }));
}

export function Wheel({ options, mode, phase, randomness, onStageChange, className }: WheelProps) {
  const reduceMotion = useReduceMotion();
  const w = useT().wheel;
  // Ids of the gradients inside this wheel's SVG, safe to use in `url(#...)`.
  const uid = `wheel${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const rotation = useMotionValue(0);
  const runId = useRef(0);
  const playing = useRef<ReturnType<typeof animate> | null>(null);

  const amounts = useMemo(() => options.map((option) => option.amount), [options]);

  const outcome = useMemo<WheelOutcome | null>(() => {
    if (phase !== "settled" || !randomness) return null;
    return mode === "wheelInstant"
      ? settleInstant(amounts, randomness)
      : settleElimination(amounts, randomness);
  }, [phase, randomness, mode, amounts]);

  // Before the result exists the stage follows the on-chain phase directly. Afterwards it
  // follows the reveal; "pending" covers the moment between the result arriving and the first
  // spin starting, so the outcome never flashes on screen early.
  const [reveal, setReveal] = useState<RevealStage>(() =>
    phase === "settled" ? { name: "done" } : { name: "pending" },
  );
  const stage = useMemo<WheelStage>(() => {
    if (phase === "open") return { name: "open" };
    if (phase === "waiting") return { name: "waiting" };
    if (reveal.name === "pending") return outcome ? { name: "waiting" } : { name: "done" };
    return reveal;
  }, [phase, reveal, outcome]);

  const reportStage = useEffectEvent((next: WheelStage) => onStageChange?.(next));
  useEffect(() => {
    reportStage(stage);
  }, [stage]);

  // Order of the backed options fixes each option's colour for the whole auction.
  const colorOf = useMemo(() => {
    const backed = options
      .map((option, index) => ({ index, amount: option.amount }))
      .filter((entry) => entry.amount > 0n)
      .map((entry) => entry.index);
    return (index: number) => sliceColor(Math.max(backed.indexOf(index), 0), backed.length);
  }, [options]);

  /** Which slices are on the wheel right now. */
  const candidates = useMemo<WheelCandidate[]>(() => {
    if (outcome && (stage.name === "spinning" || stage.name === "landed")) {
      return outcome.rounds[stage.round]?.candidates ?? [];
    }
    if (outcome && stage.name === "done") {
      if (mode === "wheelInstant") return outcome.rounds[0]?.candidates ?? [];
      return outcome.winnerIndex === NO_WINNER ? [] : [{ index: outcome.winnerIndex, weight: 1n }];
    }
    return openingCandidates(options, mode);
  }, [outcome, stage, options, mode]);

  const stopAnimation = () => {
    playing.current?.stop();
    playing.current = null;
  };

  const showFinal = useCallback(() => {
    runId.current += 1;
    stopAnimation();
    if (outcome && mode === "wheelInstant" && outcome.rounds[0]) {
      const round = outcome.rounds[0];
      const theta = Number((round.target * 3_600_000n) / round.totalWeight) / 10_000;
      rotation.set(-theta);
    } else {
      rotation.set(0);
    }
    setReveal({ name: "done" });
  }, [outcome, mode, rotation]);

  const play = useCallback(async () => {
    if (!outcome || outcome.rounds.length === 0) {
      showFinal();
      return;
    }
    if (reduceMotion) {
      showFinal();
      return;
    }
    const id = ++runId.current;
    stopAnimation();
    const rounds = outcome.rounds;
    // Keep the whole reveal near 25 s however many options there are.
    const spinSeconds = Math.min(4.4, Math.max(1.7, 24 / rounds.length));
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    for (let index = 0; index < rounds.length; index++) {
      if (runId.current !== id) return;
      const round = rounds[index]!;
      setReveal({ name: "spinning", round: index });
      // Let React draw this round's slices before the wheel starts to move.
      await wait(index === 0 ? 30 : 260);
      if (runId.current !== id) return;

      const turns = index === 0 ? 5 : 3;
      playing.current = animate(
        rotation,
        landingRotation(rotation.get(), round.target, round.totalWeight, turns),
        { duration: spinSeconds, ease: SPIN_EASE },
      );
      await playing.current;
      if (runId.current !== id) return;

      setReveal({ name: "landed", round: index });
      wheelSound.land();
      await wait(mode === "wheelInstant" ? 600 : 1150);
    }
    if (runId.current !== id) return;
    if (mode !== "wheelInstant") rotation.set(0);
    setReveal({ name: "done" });
    if (outcome.winnerIndex !== NO_WINNER) wheelSound.win();
  }, [outcome, reduceMotion, mode, rotation, showFinal]);

  // Follow the on-chain phase: idle spin while waiting, reveal when the result arrives.
  const previousPhase = useRef(phase);
  useEffect(() => {
    const before = previousPhase.current;
    previousPhase.current = phase;

    if (phase === "open") {
      runId.current += 1;
      stopAnimation();
      rotation.set(0);
      return;
    }
    if (phase === "waiting") {
      runId.current += 1;
      stopAnimation();
      if (!reduceMotion) {
        // Constant motion while there is nothing to show yet: linear, endless.
        playing.current = animate(rotation, rotation.get() + 360, {
          duration: 1.6,
          ease: "linear",
          repeat: Infinity,
        });
      }
      return;
    }
    // Settled. Play the reveal only for viewers who watched it happen; a page that loads an
    // already finished auction shows the result and offers a replay.
    // The same phase with new data (a refetch) keeps whatever is on screen.
    if (before !== "settled" && outcome) void play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, outcome]);

  useEffect(
    () => () => {
      runId.current += 1;
      stopAnimation();
    },
    [],
  );

  // ---- geometry of the current slices ---------------------------------------

  const total = candidates.reduce((sum, candidate) => sum + candidate.weight, 0n);
  const slices: (WheelCandidate & { from: number; to: number; span: number })[] = [];
  for (const candidate of candidates) {
    const from = slices.at(-1)?.to ?? 0;
    const span = total === 0n ? 0 : Number((candidate.weight * 3_600_000n) / total) / 10_000;
    slices.push({ ...candidate, from, to: from + span, span });
  }

  // ---- sound ------------------------------------------------------------------

  // What the tick listener needs from the latest render, without re-subscribing every time.
  const live = useRef<{ spinning: boolean; edges: number[] }>({ spinning: false, edges: [] });
  useEffect(() => {
    live.current = {
      spinning: stage.name === "spinning",
      edges: slices.map((slice) => slice.to),
    };
  });

  useEffect(() => {
    let under = -1;
    let lastTick = 0;
    return rotation.on("change", (value) => {
      const { spinning, edges } = live.current;
      if (!spinning || edges.length < 2) {
        under = -1;
        return;
      }
      // Which slice is under the pointer: the wheel turns clockwise under a fixed pointer.
      const angle = (((-value) % 360) + 360) % 360;
      let index = edges.findIndex((edge) => angle < edge);
      if (index === -1) index = edges.length - 1;
      if (index === under) return;
      const first = under === -1;
      under = index;
      const now = performance.now();
      if (first || now - lastTick < MIN_TICK_GAP_MS) return;
      lastTick = now;
      wheelSound.tick();
    });
  }, [rotation]);

  // Browsers keep audio asleep until the page has been clicked; any click here wakes it, so
  // a spin that starts on its own (the result arriving from the chain) can be heard.
  useEffect(() => {
    const unlock = () => wheelSound.unlock();
    window.addEventListener("click", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("click", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  const landedOn =
    stage.name === "landed" && outcome ? outcome.rounds[stage.round]?.picked : undefined;
  const isBusy = stage.name === "spinning" || stage.name === "landed";
  const roundCount = outcome?.rounds.length ?? 0;
  const winner =
    outcome && outcome.winnerIndex !== NO_WINNER ? options[outcome.winnerIndex] : undefined;

  const hubTop =
    stage.name === "waiting"
      ? w.asking
      : stage.name === "spinning" || stage.name === "landed"
        ? mode === "wheelInstant"
          ? w.spinning
          : w.round(stage.round + 1)
        : stage.name === "done"
          ? w.winner
          : `${backedOptions(amounts)}`;
  const hubBottom =
    stage.name === "waiting"
      ? w.oracle
      : stage.name === "spinning" || stage.name === "landed"
        ? mode === "wheelInstant"
          ? ""
          : w.ofRounds(roundCount)
        : stage.name === "done"
          ? ""
          : w.onTheWheel;

  const announcement =
    stage.name === "landed" && landedOn !== undefined
      ? mode === "wheelInstant"
        ? w.stoppedOn(options[landedOn]?.label ?? "")
        : w.roundOut(stage.round + 1, options[landedOn]?.label ?? "")
      : stage.name === "done" && winner
        ? w.wins(winner.label)
        : stage.name === "waiting"
          ? w.waiting
          : "";

  const celebrating = stage.name === "done" && Boolean(winner);

  return (
    <div className={clsx("flex flex-col items-center", className)}>
      <div className="relative aspect-square w-full max-w-[440px]">
        {/* Light behind the wheel: a quiet glow in the brand colours, and once a winner is
            on-chain, slow rays from behind the hub (a live shader; the same light in CSS
            without WebGPU or with reduced motion). Faded out at the edges into the panel. */}
        <div
          className="pointer-events-none absolute -inset-[14%] [mask-image:radial-gradient(closest-side,black_55%,transparent_100%)]"
          aria-hidden
        >
          <div
            className={clsx(
              "absolute inset-0 transition-opacity duration-700",
              celebrating ? "opacity-0" : "opacity-100",
            )}
            style={{
              background:
                "radial-gradient(closest-side, rgb(153 69 255 / 0.22) 0%, rgb(20 241 149 / 0.08) 60%, transparent 100%)",
            }}
          />
          {celebrating ? <ShaderBackdrop scene="burst" resolution={0.5} /> : null}
        </div>

        {/* Pointer: fixed, the wheel turns under it. */}
        <svg
          viewBox="0 0 40 34"
          className="absolute -top-1 left-1/2 z-10 w-9 -translate-x-1/2 drop-shadow-[0_4px_8px_rgb(0_0_0/0.6)]"
          aria-hidden
        >
          <path d="M4 0h32L20 34 4 0Z" fill="#fff" />
        </svg>

        <motion.div
          className="relative size-full"
          style={{ rotate: rotation, willChange: isBusy || stage.name === "waiting" ? "transform" : "auto" }}
          aria-hidden
        >
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="size-full">
            <defs>
              {/* Depth without a light source that would turn with the wheel: a little
                  darker towards the hub, a breath of light at the rim. */}
              <radialGradient id={`${uid}-shade`} cx="50%" cy="50%" r="50%">
                <stop offset="0.28" stopColor="#000" stopOpacity="0.42" />
                <stop offset="0.62" stopColor="#000" stopOpacity="0.1" />
                <stop offset="0.94" stopColor="#000" stopOpacity="0" />
                <stop offset="1" stopColor="#fff" stopOpacity="0.1" />
              </radialGradient>
              <linearGradient id={`${uid}-rim`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#9945ff" />
                <stop offset="1" stopColor="#14f195" />
              </linearGradient>
            </defs>
            {/* Surfaces come from the theme, so the wheel sits right on either background. */}
            <circle
              cx={CENTER}
              cy={CENTER}
              r={RADIUS + 8}
              fill="var(--color-elev)"
              stroke={`url(#${uid}-rim)`}
              strokeOpacity={0.55}
              strokeWidth={1.5}
            />
            {/* Studs on the rim, one every ten degrees, so the turning reads even on a wheel
                with a single slice. */}
            {Array.from({ length: 36 }, (_, index) => {
              const [x, y] = polar(index * 10, RADIUS + 4.5);
              return (
                <circle
                  key={index}
                  cx={x}
                  cy={y}
                  r={index % 3 === 0 ? 1.6 : 1}
                  fill="#fff"
                  fillOpacity={index % 3 === 0 ? 0.5 : 0.22}
                />
              );
            })}
            {slices.length === 0 ? (
              <circle cx={CENTER} cy={CENTER} r={RADIUS} fill="var(--color-elev-2)" />
            ) : slices.length === 1 ? (
              <circle cx={CENTER} cy={CENTER} r={RADIUS} fill={colorOf(slices[0]!.index).fill} />
            ) : (
              slices.map((slice) => {
                const color = colorOf(slice.index);
                const mid = (slice.from + slice.to) / 2;
                const hit = landedOn === slice.index;
                const dimmed = landedOn !== undefined && !hit;
                return (
                  <g
                    key={slice.index}
                    className="transition-opacity duration-200"
                    style={{ opacity: dimmed ? 0.35 : 1 }}
                  >
                    <path
                      d={slicePath(slice.from, slice.to)}
                      fill={hit ? "#ffffff" : color.fill}
                      stroke="var(--color-bg)"
                      strokeWidth={2}
                    />
                    {slice.span >= 11 ? (
                      <g transform={`rotate(${mid} ${CENTER} ${CENTER})`}>
                        <text
                          x={CENTER}
                          y={CENTER - (HUB_RADIUS + RADIUS) / 2}
                          // Labels run along the radius; on the left half they are flipped so
                          // that no label is upside down when the wheel is at rest.
                          transform={`rotate(${mid % 360 > 180 ? 90 : -90} ${CENTER} ${CENTER - (HUB_RADIUS + RADIUS) / 2})`}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize={slice.span > 28 ? 17 : 14}
                          fontWeight={600}
                          letterSpacing="-0.01em"
                          fill={hit ? "#000000" : color.ink}
                        >
                          {truncate(options[slice.index]?.label ?? "", slice.span > 28 ? 16 : 12)}
                        </text>
                      </g>
                    ) : null}
                  </g>
                );
              })
            )}
            {slices.length > 0 ? (
              <circle cx={CENTER} cy={CENTER} r={RADIUS} fill={`url(#${uid}-shade)`} pointerEvents="none" />
            ) : null}
            <circle
              cx={CENTER}
              cy={CENTER}
              r={HUB_RADIUS + 6}
              fill="var(--color-bg)"
              stroke="rgb(255 255 255 / 0.14)"
              strokeWidth={1}
            />
            <circle
              cx={CENTER}
              cy={CENTER}
              r={HUB_RADIUS + 12}
              fill="none"
              stroke="rgb(0 0 0 / 0.35)"
              strokeWidth={6}
            />
          </svg>
        </motion.div>

        {/* Hub: does not rotate. */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          {/* A size container, so the winner's name can be set relative to the hub's width. */}
          <div className="flex size-[28%] flex-col items-center justify-center text-center [container-type:inline-size]">
            {stage.name === "done" && winner ? (
              <motion.div
                initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.35, ease: SPIN_EASE }}
              >
                <div className="eyebrow text-[10px] text-green">{w.winner}</div>
                <div
                  className="display line-clamp-2 leading-tight wrap-anywhere"
                  style={{ fontSize: hubLabelSize(truncate(winner.label, 24)) }}
                >
                  {truncate(winner.label, 24)}
                </div>
              </motion.div>
            ) : (
              <>
                <div className="stat text-xl">{hubTop}</div>
                <div className="text-[11px] font-medium text-muted">{hubBottom}</div>
              </>
            )}
          </div>
        </div>
      </div>

      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>

      <div className="mt-4 flex min-h-9 items-center gap-2">
        {isBusy ? (
          <Button
            variant="secondary"
            size="sm"
            icon={<FastForward className="size-4" aria-hidden />}
            onClick={showFinal}
          >
            {w.skip}
          </Button>
        ) : stage.name === "done" && outcome && outcome.rounds.length > 0 && !reduceMotion ? (
          <Button
            variant="secondary"
            size="sm"
            icon={<RotateCcw className="size-4" aria-hidden />}
            onClick={() => void play()}
          >
            {w.replay}
          </Button>
        ) : null}
        {/* Nothing moves with reduced motion, so there is nothing to hear either. */}
        {phase !== "open" && !reduceMotion ? <SoundToggle /> : null}
      </div>
    </div>
  );
}

/** Mutes and unmutes the wheel. The same preference as "Wheel sound" in Settings. */
function SoundToggle() {
  const on = usePrefs().sound === "on";
  const w = useT().wheel;
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={w.sound}
      title={on ? w.mute : w.unmute}
      onClick={() => {
        setPref("sound", on ? "off" : "on");
        // Switching it on is a click, which is what lets the browser start audio.
        if (!on) wheelSound.unlock();
      }}
      className="pressable inline-flex size-9 items-center justify-center rounded-full text-muted hover:bg-white/6 hover:text-ink"
    >
      {on ? <Volume2 className="size-4" aria-hidden /> : <VolumeX className="size-4" aria-hidden />}
    </button>
  );
}
