"use client";

/* eslint-disable @next/next/no-img-element */
import { address as toAddress, type Address, type Instruction } from "@solana/kit";
import { clsx } from "clsx";
import { ArrowRight, Disc3, HandCoins, Handshake, ImagePlus, Plus, Trash2, X } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { toast } from "sonner";

import { useUi } from "@/app/providers";
import { ClaimUsername } from "@/components/profile/claim-username";
import { KIND_GLOW } from "@/components/post/post-bits";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Field, inputClass, Skeleton } from "@/components/ui/misc";
import { AuctionMode, fetchProfile, FundingMode } from "@/generated/vouch";
import { useAppNavigate } from "@/components/ui/sensitive";
import { api } from "@/lib/client/api";
import { apiErrorMessage, describeError } from "@/lib/client/errors";
import {
  cleanAmountInput,
  formatNumber,
  formatSpanShort,
  formatUsd,
  parseUsd,
} from "@/lib/client/format";
import { useBalances, useEnsureSession, useTx, useWallet } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import { useProfile } from "@/lib/client/profiles";
import { uploadMedia } from "@/lib/client/media";
import { fromHex } from "@/lib/shared/content";
import { createAsk, createAuction, createPromise } from "@/lib/solana/actions";
import { profilePda } from "@/lib/solana/pdas";

type Kind = "ask" | "promise" | "auction";

const MINUTE = 60;
const HOUR = 3600;
const DAY = 86_400;

const KINDS: { kind: Kind; icon: ReactNode }[] = [
  { kind: "ask", icon: <HandCoins className="size-5 text-kind-ask" aria-hidden /> },
  { kind: "promise", icon: <Handshake className="size-5 text-kind-promise" aria-hidden /> },
  { kind: "auction", icon: <Disc3 className="size-5 text-kind-auction" aria-hidden /> },
];

// Time windows in seconds; the chips name them in the language on screen.
// The short ones exist so that a whole flow can be watched end to end on devnet.
const DEADLINES = [3 * MINUTE, 10 * MINUTE, HOUR, DAY, 3 * DAY, 7 * DAY, 30 * DAY];
const DELIVERIES = [10 * MINUTE, DAY, 7 * DAY, 30 * DAY];
const REVIEWS = [2 * MINUTE, HOUR, DAY, 3 * DAY];
const BOND_PERCENTS = [10, 25, 50, 100];

const AUCTION_MODES = [
  { mode: AuctionMode.WheelElimination, name: "wheelElimination" },
  { mode: AuctionMode.WheelInstant, name: "wheelInstant" },
  { mode: AuctionMode.TopWins, name: "topWins" },
] as const;

type Media = { key: string; kind: "image" | "video"; preview: string; width?: number; height?: number };

export function CreateFlow() {
  const navigate = useAppNavigate();
  const { client, address, ready } = useWallet();
  const { openWallet } = useUi();
  const profile = useProfile(address);
  const ensureSession = useEnsureSession();
  const tx = useTx();
  const t = useT();
  const c = t.create;
  const balances = useBalances(address);

  const [kind, setKind] = useState<Kind | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [media, setMedia] = useState<Media | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deadline, setDeadline] = useState(7 * DAY);
  const fileInput = useRef<HTMLInputElement>(null);

  const [goal, setGoal] = useState("100");
  const [fundingMode, setFundingMode] = useState(FundingMode.AllOrNothing);
  const [bondPercent, setBondPercent] = useState(10);
  const [delivery, setDelivery] = useState(7 * DAY);
  const [review, setReview] = useState(DAY);

  const [auctionMode, setAuctionMode] = useState(AuctionMode.WheelElimination);
  const [options, setOptions] = useState(["", ""]);
  const [viewerOptions, setViewerOptions] = useState(true);
  const [minContribution, setMinContribution] = useState("1");
  const [newOptionMin, setNewOptionMin] = useState("5");
  const [busy, setBusy] = useState(false);

  // ---- gates ---------------------------------------------------------------

  if (!ready) return <Skeleton className="h-64 w-full" />;

  if (!address) {
    return (
      <Intro title={c.connectTitle} line={c.connectBody}>
        <Button size="lg" onClick={openWallet}>
          {t.common.connectWallet}
        </Button>
      </Intro>
    );
  }

  if (profile.isLoading) return <Skeleton className="h-64 w-full" />;
  if (!profile.data?.profile.onChain) {
    return (
      <Intro title={c.nameTitle} line={c.nameBody}>
        <ClaimUsername onDone={() => void profile.refetch()} />
      </Intro>
    );
  }

  if (!kind) {
    return (
      <div className="mx-auto max-w-3xl">
        <h1 className="display text-[40px] wrap-anywhere sm:text-[52px]">{c.chooseTitle}</h1>
        {/* Three rows of one list, divided by hairlines: a choice, not three competing cards. */}
        <div className="mt-8 overflow-hidden rounded-2xl border border-line">
          {KINDS.map((entry, index) => (
            <button
              key={entry.kind}
              type="button"
              onClick={() => {
                setKind(entry.kind);
                if (entry.kind === "auction") setDeadline(HOUR);
              }}
              className="group flex w-full items-start gap-4 border-t border-line p-5 text-left transition-colors duration-200 first:border-t-0 hover:bg-white/4 focus-visible:-outline-offset-2 sm:gap-5 sm:p-6"
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-white/4 text-ink">
                {entry.icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className="eyebrow block text-faint">{String(index + 1).padStart(2, "0")}</span>
                <span className="display mt-1.5 block text-2xl wrap-anywhere">{c.kinds[entry.kind].title}</span>
                <span className="mt-2 block text-[15px] leading-relaxed text-muted">
                  {c.kinds[entry.kind].line}
                </span>
              </span>
              <ArrowRight
                className="mt-1 size-5 shrink-0 text-faint transition-colors duration-200 group-hover:text-ink"
                aria-hidden
              />
            </button>
          ))}
        </div>
      </div>
    );
  }

  // ---- derived values and validation ----------------------------------------

  const goalAmount = parseUsd(goal);
  const bondAmount = goalAmount ? (goalAmount * BigInt(bondPercent) + 99n) / 100n : 0n;
  const minAmount = parseUsd(minContribution);
  const newOptionAmount = parseUsd(newOptionMin);
  const cleanOptions = options.map((option) => option.trim()).filter(Boolean);
  const titleBytes = new TextEncoder().encode(title.trim()).length;

  const problems: string[] = [];
  if (titleBytes === 0) problems.push(c.problems.title);
  if (titleBytes > 80) problems.push(c.problems.titleLong);
  if (kind !== "auction") {
    if (!goalAmount || goalAmount < 10_000n) problems.push(c.problems.goal);
  }
  if (kind === "promise" && balances.data && bondAmount > balances.data.usdc) {
    problems.push(c.problems.bond(formatUsd(bondAmount), formatUsd(balances.data.usdc)));
  }
  if (kind === "auction") {
    if (new Set(cleanOptions).size !== cleanOptions.length) problems.push(c.problems.duplicateOptions);
    if (cleanOptions.some((option) => new TextEncoder().encode(option).length > 32)) {
      problems.push(c.problems.optionLong);
    }
    if (cleanOptions.length < 2 && !viewerOptions) problems.push(c.problems.twoOptions);
    if (!minAmount || minAmount < 10_000n) problems.push(c.problems.minimum);
    if (viewerOptions && (!newOptionAmount || !minAmount || newOptionAmount < minAmount)) {
      problems.push(c.problems.newOptionPrice);
    }
  }

  // ---- actions ---------------------------------------------------------------

  const pickMedia = async (file: File | undefined) => {
    if (!file) return;
    if (!(await ensureSession())) return;
    setUploading(true);
    try {
      const uploaded = await uploadMedia(file, "public");
      setMedia({
        key: uploaded.key,
        kind: uploaded.prepared.kind,
        preview: URL.createObjectURL(uploaded.prepared.blob),
        width: uploaded.prepared.width,
        height: uploaded.prepared.height,
      });
    } catch (error) {
      toast.error(c.uploadFailed, { description: describeError(error) });
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const publish = async () => {
    if (problems.length > 0) return;
    setBusy(true);
    try {
      if (!(await ensureSession())) return;

      // The content is stored first; the transaction then commits to its SHA-256.
      const { contentHash } = await api.saveContent({
        description: description.trim(),
        media: media ? [{ key: media.key, kind: media.kind, width: media.width, height: media.height }] : [],
      });

      let post: Address | undefined;
      // Transactions that add the options which did not fit into the first one (rare).
      let followUp: Instruction[][] = [];
      const signature = await tx.send(
        async (signer) => {
          // Read the post counter straight from the chain: it decides the new post's address.
          const profile = await fetchProfile(client.rpc, await profilePda(signer.address), {
            commitment: "confirmed",
          });
          const base = {
            postId: profile.data.postCount,
            title: title.trim(),
            contentHash: fromHex(contentHash),
            deadlineTs: BigInt(Math.floor(Date.now() / 1000) + deadline),
          };
          const built =
            kind === "ask"
              ? await createAsk(signer, { ...base, goalAmount: goalAmount!, fundingMode })
              : kind === "promise"
                ? await createPromise(signer, {
                    ...base,
                    goalAmount: goalAmount!,
                    bondAmount,
                    deliverySecs: BigInt(delivery),
                    reviewSecs: BigInt(review),
                  })
                : await createAuction(signer, {
                    ...base,
                    mode: auctionMode,
                    options: cleanOptions,
                    allowViewerOptions: viewerOptions,
                    minContribution: minAmount!,
                    newOptionMin: viewerOptions ? newOptionAmount! : minAmount!,
                  });
          post = built.post;
          followUp = "followUp" in built ? (built.followUp as Instruction[][]) : [];
          return built.instructions;
        },
        {
          pending: c.publishing,
          success: kind === "promise" ? c.publishedPromise : c.published,
          invalidate: [["feed"], ["me"], ["profile"]],
        },
      );
      if (signature) {
        for (const instructions of followUp) {
          // If this one is declined the auction is already live; the creator can add the
          // remaining options from the post page.
          await tx.send(async () => instructions, {
            pending: c.addingOptions,
            success: c.optionsAdded,
            invalidate: [["feed"]],
          });
        }
      }
      if (signature && post) navigate.push(`/p/${toAddress(post)}`);
    } catch (error) {
      toast.error(c.notPublished, {
        description: apiErrorMessage(error, t.common.somethingWrong),
      });
    } finally {
      setBusy(false);
    }
  };

  const kindInfo = c.kinds[kind];

  // ---- form ------------------------------------------------------------------

  return (
    <form
      className="relative isolate mx-auto max-w-2xl"
      onSubmit={(event) => {
        event.preventDefault();
        void publish();
      }}
    >
      <button
        type="button"
        onClick={() => setKind(null)}
        className="pressable -ml-1 inline-flex items-center gap-1.5 rounded-sm text-[13px] font-medium text-muted hover:text-ink"
      >
        <X className="size-4" aria-hidden />
        {c.changeType}
      </button>
      {/* The kind carries its colour from the chooser into the form: its icon, and the same
          soft light the post will wear once it is published. */}
      <div
        className="pointer-events-none absolute -top-20 -left-24 -z-10 h-[380px] w-[min(680px,100vw)] max-sm:-left-4"
        style={{
          background: `radial-gradient(closest-side, rgb(${KIND_GLOW[kind].colour} / ${KIND_GLOW[kind].strength * 0.36}) 0%, transparent 100%)`,
        }}
        aria-hidden
      />
      <h1 className="display mt-3 flex items-center gap-3 text-[40px] sm:gap-4 sm:text-[52px]">
        <span
          className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-line bg-white/4 sm:size-14 [&>svg]:size-6 sm:[&>svg]:size-7"
          aria-hidden
        >
          {KINDS.find((entry) => entry.kind === kind)?.icon}
        </span>
        <span className="min-w-0 wrap-anywhere">{kindInfo.heading}</span>
      </h1>

      <div className="mt-8 flex flex-col gap-7">
        <Field
          label={kind === "auction" ? c.question : c.titleLabel}
          htmlFor="title"
          hint={c.titleHint(titleBytes)}
        >
          <input
            id="title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={80}
            placeholder={kindInfo.placeholder}
            className={inputClass}
            enterKeyHint="next"
          />
        </Field>

        <Field label={c.details} htmlFor="description" hint={c.detailsHint}>
          <textarea
            id="description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={4000}
            rows={4}
            className={clsx(inputClass, "resize-y")}
          />
        </Field>

        <Field label={c.media} hint={c.mediaHint}>
          {media ? (
            <div className="relative w-full max-w-xs overflow-hidden rounded-xl border border-line-strong">
              {media.kind === "image" ? (
                <img src={media.preview} alt={c.mediaAlt} className="block max-h-72 w-full object-cover" />
              ) : (
                <video src={media.preview} className="block max-h-72 w-full" controls muted playsInline />
              )}
              <button
                type="button"
                onClick={() => setMedia(null)}
                className="on-media pressable absolute top-2 right-2 flex size-9 items-center justify-center rounded-full text-white"
                aria-label={c.removeMedia}
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            </div>
          ) : (
            <Button
              variant="secondary"
              loading={uploading}
              icon={<ImagePlus className="size-4" aria-hidden />}
              onClick={() => fileInput.current?.click()}
            >
              {c.addMedia}
            </Button>
          )}
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
            className="sr-only"
            tabIndex={-1}
            onChange={(event) => void pickMedia(event.target.files?.[0])}
          />
        </Field>

        {kind !== "auction" ? (
          <Field label={c.goal} htmlFor="goal">
            <MoneyInput id="goal" value={goal} onChange={setGoal} />
          </Field>
        ) : null}

        {kind === "ask" ? (
          <fieldset>
            <legend className="mb-2 text-[13px] font-medium">{c.ifNotReached}</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Choice
                selected={fundingMode === FundingMode.AllOrNothing}
                onSelect={() => setFundingMode(FundingMode.AllOrNothing)}
                title={c.allOrNothing}
                line={c.allOrNothingLine}
              />
              <Choice
                selected={fundingMode === FundingMode.KeepWhatYouRaise}
                onSelect={() => setFundingMode(FundingMode.KeepWhatYouRaise)}
                title={c.keep}
                line={c.keepLine}
              />
            </div>
          </fieldset>
        ) : null}

        {kind === "promise" ? (
          <>
            <fieldset>
              <legend className="mb-2 text-[13px] font-medium">{c.bond}</legend>
              <div className="flex flex-wrap gap-2">
                {BOND_PERCENTS.map((percent) => (
                  <Chip key={percent} selected={bondPercent === percent} onClick={() => setBondPercent(percent)}>
                    {percent}%
                  </Chip>
                ))}
              </div>
              <p className="mt-2 text-[13px] leading-snug text-muted">
                {c.bondNote(
                  <span className="nums font-medium text-ink">{formatUsd(bondAmount)}</span>,
                )}
              </p>
            </fieldset>
            <PresetRow
              label={c.delivery}
              presets={DELIVERIES}
              value={delivery}
              onChange={setDelivery}
            />
            <PresetRow
              label={c.review}
              presets={REVIEWS}
              value={review}
              onChange={setReview}
              hint={c.reviewHint}
            />
          </>
        ) : null}

        {kind === "auction" ? (
          <>
            <fieldset>
              <legend className="mb-2 text-[13px] font-medium">{c.howItEnds}</legend>
              <div className="grid grid-cols-1 gap-2">
                {AUCTION_MODES.map((entry) => (
                  <Choice
                    key={entry.mode}
                    selected={auctionMode === entry.mode}
                    onSelect={() => setAuctionMode(entry.mode)}
                    title={t.auction.modes[entry.name].name}
                    line={t.auction.modes[entry.name].short}
                  />
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend className="mb-2 text-[13px] font-medium">{c.options}</legend>
              <div className="flex flex-col gap-2">
                {options.map((option, index) => (
                  <div key={index} className="flex gap-2">
                    <input
                      value={option}
                      onChange={(event) =>
                        setOptions((list) => list.map((item, i) => (i === index ? event.target.value : item)))
                      }
                      maxLength={32}
                      placeholder={c.optionNumber(index + 1)}
                      aria-label={c.optionNumber(index + 1)}
                      className={inputClass}
                    />
                    <button
                      type="button"
                      onClick={() => setOptions((list) => list.filter((_, i) => i !== index))}
                      disabled={options.length <= 1}
                      className="pressable flex w-12 shrink-0 items-center justify-center rounded-lg border border-line-strong text-muted hover:border-white/40 hover:text-ink disabled:opacity-40"
                      aria-label={c.removeOption(index + 1)}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </div>
                ))}
              </div>
              {options.length < 16 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-2 -ml-4"
                  icon={<Plus className="size-4" aria-hidden />}
                  onClick={() => setOptions((list) => [...list, ""])}
                >
                  {c.addOption}
                </Button>
              ) : null}
            </fieldset>

            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={viewerOptions}
                onChange={(event) => setViewerOptions(event.target.checked)}
                className="mt-0.5 size-5 shrink-0 accent-[#14f195]"
              />
              <span>
                <span className="block font-medium">{c.viewerOptions}</span>
                <span className="block text-[13px] text-muted">{c.viewerOptionsHint}</span>
              </span>
            </label>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <Field label={c.minContribution} htmlFor="min-contribution">
                <MoneyInput id="min-contribution" value={minContribution} onChange={setMinContribution} />
              </Field>
              {viewerOptions ? (
                <Field label={c.newOptionPrice} htmlFor="new-option-min">
                  <MoneyInput id="new-option-min" value={newOptionMin} onChange={setNewOptionMin} />
                </Field>
              ) : null}
            </div>
          </>
        ) : null}

        <PresetRow
          label={kind === "auction" ? c.backingCloses : c.fundingCloses}
          presets={DEADLINES}
          value={deadline}
          onChange={setDeadline}
          hint={c.deadlineHint}
        />
      </div>

      <div className="mt-10 border-t border-line pt-6">
        {problems.length > 0 ? (
          <ul className="mb-4 flex flex-col gap-1 text-[13px] text-warn" role="status">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        ) : null}
        <Button type="submit" size="lg" loading={busy || tx.pending} disabled={problems.length > 0 || uploading}>
          {kindInfo.publish}
        </Button>
        <p className="mt-3 max-w-lg text-[12px] leading-relaxed text-faint">
          {c.rentNote(
            formatNumber(kind === "auction" ? 0.0096 : 0.0043),
            kind === "promise" ? formatUsd(bondAmount) : null,
          )}
        </p>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Small form parts
// ---------------------------------------------------------------------------

function Intro({ title, line, children }: { title: string; line: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl py-4 lg:py-10">
      <h1 className="display text-[40px] wrap-anywhere sm:text-[52px]">{title}</h1>
      <p className="mt-4 max-w-lg text-[17px] leading-relaxed text-muted">{line}</p>
      <div className="mt-8">{children}</div>
    </div>
  );
}

function MoneyInput({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="flex items-center rounded-lg border border-line-strong bg-white/4 transition-colors duration-200 focus-within:border-white/70">
      <span className="pl-4 text-faint" aria-hidden>
        $
      </span>
      <input
        id={id}
        value={value}
        onChange={(event) => onChange(cleanAmountInput(event.target.value))}
        inputMode="decimal"
        autoComplete="off"
        className="nums w-full min-w-0 bg-transparent px-2 py-3 outline-none"
      />
      <span className="eyebrow pr-4 text-faint">USDC</span>
    </div>
  );
}

function Choice({
  selected,
  onSelect,
  title,
  line,
}: {
  selected: boolean;
  onSelect: () => void;
  title: string;
  line: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={clsx(
        "pressable rounded-lg border p-4 text-left",
        selected ? "border-white bg-white text-black" : "border-line-strong bg-white/4 hover:border-white/40",
      )}
    >
      <span className="block font-medium">{title}</span>
      <span className={clsx("mt-1 block text-[13px] leading-snug", selected ? "text-black/70" : "text-muted")}>
        {line}
      </span>
    </button>
  );
}

function PresetRow({
  label,
  presets,
  value,
  onChange,
  hint,
}: {
  label: string;
  /** Time windows in seconds. */
  presets: number[];
  value: number;
  onChange: (value: number) => void;
  hint?: string;
}) {
  // The chips are named from the dictionary, so they follow the language.
  useT();
  return (
    <fieldset>
      <legend className="mb-2 text-[13px] font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {presets.map((secs) => (
          <Chip key={secs} selected={value === secs} onClick={() => onChange(secs)}>
            {formatSpanShort(secs)}
          </Chip>
        ))}
      </div>
      {hint ? <p className="mt-2 text-[13px] leading-snug text-muted">{hint}</p> : null}
    </fieldset>
  );
}
