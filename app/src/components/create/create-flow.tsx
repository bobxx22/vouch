"use client";

/* eslint-disable @next/next/no-img-element */
import { address as toAddress, type Address, type Instruction } from "@solana/kit";
import { clsx } from "clsx";
import { Disc3, HandCoins, Handshake, ImagePlus, Plus, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useRef, useState } from "react";
import { toast } from "sonner";

import { useUi } from "@/app/providers";
import { ClaimUsername } from "@/components/profile/claim-username";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Field, inputClass, Skeleton } from "@/components/ui/misc";
import { AuctionMode, fetchProfile, FundingMode } from "@/generated/vouch";
import { api, ApiClientError } from "@/lib/client/api";
import { formatUsd, parseUsd } from "@/lib/client/format";
import { useBalances, useEnsureSession, useTx, useWallet } from "@/lib/client/hooks";
import { useProfile } from "@/lib/client/profiles";
import { uploadMedia } from "@/lib/client/media";
import { fromHex } from "@/lib/shared/content";
import { createAsk, createAuction, createPromise } from "@/lib/solana/actions";
import { profilePda } from "@/lib/solana/pdas";

type Kind = "ask" | "promise" | "auction";

const MINUTE = 60;
const HOUR = 3600;
const DAY = 86_400;

const KINDS: { kind: Kind; title: string; line: string; icon: ReactNode }[] = [
  {
    kind: "ask",
    title: "Ask",
    line: "Say what you need. Supporters chip in; you choose whether it is all-or-nothing.",
    icon: <HandCoins className="size-6" aria-hidden />,
  },
  {
    kind: "promise",
    title: "Promise",
    line: "Commit to doing something once funded. You lock a bond; the money is released when supporters accept your proof.",
    icon: <Handshake className="size-6" aria-hidden />,
  },
  {
    kind: "auction",
    title: "Wheel auction",
    line: "Let people pay to push their option. A verifiably random wheel decides; everything raised is yours.",
    icon: <Disc3 className="size-6" aria-hidden />,
  },
];

const DEADLINES = [
  // The short ones exist so that a whole flow can be watched end to end on devnet.
  { secs: 3 * MINUTE, label: "3 min" },
  { secs: 10 * MINUTE, label: "10 min" },
  { secs: HOUR, label: "1 hour" },
  { secs: DAY, label: "1 day" },
  { secs: 3 * DAY, label: "3 days" },
  { secs: 7 * DAY, label: "7 days" },
  { secs: 30 * DAY, label: "30 days" },
];
const DELIVERIES = [
  { secs: 10 * MINUTE, label: "10 min" },
  { secs: DAY, label: "1 day" },
  { secs: 7 * DAY, label: "7 days" },
  { secs: 30 * DAY, label: "30 days" },
];
const REVIEWS = [
  { secs: 2 * MINUTE, label: "2 min" },
  { secs: HOUR, label: "1 hour" },
  { secs: DAY, label: "1 day" },
  { secs: 3 * DAY, label: "3 days" },
];
const BOND_PERCENTS = [10, 25, 50, 100];

const AUCTION_MODES = [
  {
    mode: AuctionMode.WheelElimination,
    title: "Elimination wheel",
    line: "Options are knocked out one by one. The more an option has, the less likely it goes. Last one standing wins.",
  },
  {
    mode: AuctionMode.WheelInstant,
    title: "Single spin",
    line: "One spin. Each option's chance to win equals its share of the pot.",
  },
  {
    mode: AuctionMode.TopWins,
    title: "Top option wins",
    line: "No wheel: the option with the most money wins.",
  },
];

type Media = { key: string; kind: "image" | "video"; preview: string; width?: number; height?: number };

export function CreateFlow() {
  const router = useRouter();
  const { client, address, ready } = useWallet();
  const { openWallet } = useUi();
  const profile = useProfile(address);
  const ensureSession = useEnsureSession();
  const tx = useTx();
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
      <Intro title="Publish a post." line="Connect a wallet to ask for support, make a promise or start a wheel auction.">
        <Button size="lg" onClick={openWallet}>
          Connect wallet
        </Button>
      </Intro>
    );
  }

  if (profile.isLoading) return <Skeleton className="h-64 w-full" />;
  if (!profile.data?.profile.onChain) {
    return (
      <Intro
        title="First, pick a name."
        line="Posts belong to a profile. Your username is reserved on-chain and becomes your link: /u/yourname."
      >
        <ClaimUsername onDone={() => void profile.refetch()} />
      </Intro>
    );
  }

  if (!kind) {
    return (
      <div className="mx-auto max-w-3xl">
        <h1 className="display text-[40px] sm:text-5xl">What are you posting?</h1>
        <div className="mt-8 grid grid-cols-1 gap-3">
          {KINDS.map((entry) => (
            <button
              key={entry.kind}
              type="button"
              onClick={() => {
                setKind(entry.kind);
                if (entry.kind === "auction") setDeadline(HOUR);
              }}
              className="pressable group flex items-start gap-5 border border-line bg-section p-5 text-left outline-none hover:border-line-strong focus-visible:border-white"
            >
              <span className="slant flex size-12 shrink-0 items-center justify-center bg-white text-black [--slant-h:3rem]">
                {entry.icon}
              </span>
              <span>
                <span className="display block text-2xl">{entry.title}</span>
                <span className="mt-1.5 block text-[15px] leading-relaxed text-muted">{entry.line}</span>
              </span>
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
  if (titleBytes === 0) problems.push("Add a title.");
  if (titleBytes > 80) problems.push("Keep the title under 80 characters.");
  if (kind !== "auction") {
    if (!goalAmount || goalAmount < 10_000n) problems.push("Set a goal of at least $0.01.");
  }
  if (kind === "promise" && balances.data && bondAmount > balances.data.usdc) {
    problems.push(
      `The bond is ${formatUsd(bondAmount)} but you have ${formatUsd(balances.data.usdc)}. Lower the goal or get test USDC on the Faucet page.`,
    );
  }
  if (kind === "auction") {
    if (new Set(cleanOptions).size !== cleanOptions.length) problems.push("Two options have the same name.");
    if (cleanOptions.some((option) => new TextEncoder().encode(option).length > 32)) {
      problems.push("Keep option names under 32 characters.");
    }
    if (cleanOptions.length < 2 && !viewerOptions) problems.push("Add at least two options, or let viewers add their own.");
    if (!minAmount || minAmount < 10_000n) problems.push("Set a minimum contribution of at least $0.01.");
    if (viewerOptions && (!newOptionAmount || !minAmount || newOptionAmount < minAmount)) {
      problems.push("The price of a new option cannot be below the minimum contribution.");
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
      toast.error("The file was not uploaded", {
        description: error instanceof Error ? error.message : "Try another file.",
      });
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
          pending: "Publishing…",
          success: kind === "promise" ? "Promise published, bond locked" : "Published",
          invalidate: [["feed"], ["me"], ["profile"]],
        },
      );
      if (signature) {
        for (const instructions of followUp) {
          // If this one is declined the auction is already live; the creator can add the
          // remaining options from the post page.
          await tx.send(async () => instructions, {
            pending: "Adding the remaining options…",
            success: "All options added",
            invalidate: [["feed"]],
          });
        }
      }
      if (signature && post) router.push(`/p/${toAddress(post)}`);
    } catch (error) {
      toast.error("Not published", {
        description: error instanceof ApiClientError ? error.message : "Something went wrong. Try again.",
      });
    } finally {
      setBusy(false);
    }
  };

  const kindInfo = KINDS.find((entry) => entry.kind === kind)!;

  // ---- form ------------------------------------------------------------------

  return (
    <form
      className="mx-auto max-w-2xl"
      onSubmit={(event) => {
        event.preventDefault();
        void publish();
      }}
    >
      <button
        type="button"
        onClick={() => setKind(null)}
        className="pressable -ml-1 inline-flex items-center gap-1.5 text-[13px] font-semibold text-muted outline-none hover:text-ink focus-visible:text-ink"
      >
        <X className="size-4" aria-hidden />
        Change type
      </button>
      <h1 className="display mt-3 text-[40px] sm:text-5xl">New {kindInfo.title.toLowerCase()}</h1>

      <div className="mt-8 flex flex-col gap-7">
        <Field
          label={kind === "auction" ? "Question" : "Title"}
          htmlFor="title"
          hint={`${titleBytes}/80. This line is stored on-chain.`}
        >
          <input
            id="title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={80}
            placeholder={
              kind === "ask"
                ? "Vet bill for my dog's surgery"
                : kind === "promise"
                  ? "I'll run a marathon if we raise $500"
                  : "Which game do I finish next?"
            }
            className={inputClass}
            enterKeyHint="next"
          />
        </Field>

        <Field label="Details" htmlFor="description" hint="Optional. Tell people why, and what they can expect.">
          <textarea
            id="description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={4000}
            rows={4}
            className={clsx(inputClass, "resize-y")}
          />
        </Field>

        <Field label="Picture or video" hint="Optional. Up to 8 MB for pictures, 40 MB for video.">
          {media ? (
            <div className="relative w-full max-w-xs overflow-hidden border border-line-strong">
              {media.kind === "image" ? (
                <img src={media.preview} alt="Selected media" className="block max-h-72 w-full object-cover" />
              ) : (
                <video src={media.preview} className="block max-h-72 w-full" controls muted playsInline />
              )}
              <button
                type="button"
                onClick={() => setMedia(null)}
                className="pressable absolute top-2 right-2 flex size-9 items-center justify-center bg-black/80 text-white outline-none focus-visible:bg-black"
                aria-label="Remove media"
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
              Add media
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
          <Field label="Goal" htmlFor="goal">
            <MoneyInput id="goal" value={goal} onChange={setGoal} />
          </Field>
        ) : null}

        {kind === "ask" ? (
          <fieldset>
            <legend className="mb-2 text-[13px] font-semibold">If the goal is not reached</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Choice
                selected={fundingMode === FundingMode.AllOrNothing}
                onSelect={() => setFundingMode(FundingMode.AllOrNothing)}
                title="All or nothing"
                line="Money stays in escrow. Miss the goal and every supporter takes theirs back."
              />
              <Choice
                selected={fundingMode === FundingMode.KeepWhatYouRaise}
                onSelect={() => setFundingMode(FundingMode.KeepWhatYouRaise)}
                title="Keep what you raise"
                line="You can claim whatever comes in, at any time. No refunds."
              />
            </div>
          </fieldset>
        ) : null}

        {kind === "promise" ? (
          <>
            <fieldset>
              <legend className="mb-2 text-[13px] font-semibold">Your bond</legend>
              <div className="flex flex-wrap gap-2">
                {BOND_PERCENTS.map((percent) => (
                  <Chip key={percent} selected={bondPercent === percent} onClick={() => setBondPercent(percent)}>
                    {percent}%
                  </Chip>
                ))}
              </div>
              <p className="mt-2 text-[13px] leading-snug text-muted">
                <span className="nums font-semibold text-ink">{formatUsd(bondAmount)}</span> of your own
                USDC is locked with the post. Keep the promise and it comes back. Break it and it is
                split between your supporters.
              </p>
            </fieldset>
            <PresetRow
              label="Time to deliver after funding closes"
              presets={DELIVERIES}
              value={delivery}
              onChange={setDelivery}
            />
            <PresetRow
              label="Review window for supporters"
              presets={REVIEWS}
              value={review}
              onChange={setReview}
              hint="Supporters approve or dispute your proof in this window. Silence counts as approval."
            />
          </>
        ) : null}

        {kind === "auction" ? (
          <>
            <fieldset>
              <legend className="mb-2 text-[13px] font-semibold">How it ends</legend>
              <div className="grid grid-cols-1 gap-2">
                {AUCTION_MODES.map((entry) => (
                  <Choice
                    key={entry.mode}
                    selected={auctionMode === entry.mode}
                    onSelect={() => setAuctionMode(entry.mode)}
                    title={entry.title}
                    line={entry.line}
                  />
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend className="mb-2 text-[13px] font-semibold">Options</legend>
              <div className="flex flex-col gap-2">
                {options.map((option, index) => (
                  <div key={index} className="flex gap-2">
                    <input
                      value={option}
                      onChange={(event) =>
                        setOptions((list) => list.map((item, i) => (i === index ? event.target.value : item)))
                      }
                      maxLength={32}
                      placeholder={`Option ${index + 1}`}
                      aria-label={`Option ${index + 1}`}
                      className={inputClass}
                    />
                    <button
                      type="button"
                      onClick={() => setOptions((list) => list.filter((_, i) => i !== index))}
                      disabled={options.length <= 1}
                      className="pressable flex w-12 shrink-0 items-center justify-center border border-line-strong text-muted outline-none hover:text-ink focus-visible:border-white disabled:opacity-40"
                      aria-label={`Remove option ${index + 1}`}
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
                  Add option
                </Button>
              ) : null}
            </fieldset>

            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={viewerOptions}
                onChange={(event) => setViewerOptions(event.target.checked)}
                className="mt-1 size-5 accent-[#14f195]"
              />
              <span>
                <span className="block font-semibold">Let viewers add options</span>
                <span className="block text-[13px] text-muted">Anyone can bring their own option by backing it.</span>
              </span>
            </label>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <Field label="Minimum contribution" htmlFor="min-contribution">
                <MoneyInput id="min-contribution" value={minContribution} onChange={setMinContribution} />
              </Field>
              {viewerOptions ? (
                <Field label="Price of a new option" htmlFor="new-option-min">
                  <MoneyInput id="new-option-min" value={newOptionMin} onChange={setNewOptionMin} />
                </Field>
              ) : null}
            </div>
          </>
        ) : null}

        <PresetRow
          label={kind === "auction" ? "Backing closes in" : "Funding closes in"}
          presets={DEADLINES}
          value={deadline}
          onChange={setDeadline}
          hint="Short windows are handy for trying the whole flow."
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
          Publish {kindInfo.title.toLowerCase()}
        </Button>
        <p className="mt-3 max-w-lg text-[12px] leading-relaxed text-faint">
          One transaction. Publishing sets aside about {kind === "auction" ? "0.0096" : "0.0043"} SOL of rent for
          the post and its escrow account
          {kind === "promise" ? `, and moves your ${formatUsd(bondAmount)} bond into that escrow` : ""}.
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
      <h1 className="display text-[40px] sm:text-5xl">{title}</h1>
      <p className="mt-4 max-w-lg text-[17px] leading-relaxed text-muted">{line}</p>
      <div className="mt-8">{children}</div>
    </div>
  );
}

function MoneyInput({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="flex items-center border border-line-strong bg-bg focus-within:border-white">
      <span className="pl-4 text-muted" aria-hidden>
        $
      </span>
      <input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/[^\d.]/g, ""))}
        inputMode="decimal"
        autoComplete="off"
        className="nums w-full min-w-0 bg-transparent px-2 py-3 outline-none"
      />
      <span className="pr-4 text-[13px] text-muted">USDC</span>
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
        "pressable border p-4 text-left outline-none focus-visible:border-white",
        selected ? "border-white bg-white text-black" : "border-line-strong bg-bg hover:border-white/50",
      )}
    >
      <span className="block font-bold">{title}</span>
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
  presets: { secs: number; label: string }[];
  value: number;
  onChange: (value: number) => void;
  hint?: string;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-[13px] font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {presets.map((preset) => (
          <Chip key={preset.secs} selected={value === preset.secs} onClick={() => onChange(preset.secs)}>
            {preset.label}
          </Chip>
        ))}
      </div>
      {hint ? <p className="mt-2 text-[13px] leading-snug text-muted">{hint}</p> : null}
    </fieldset>
  );
}
