"use client";

import { address as toAddress } from "@solana/kit";
import { clsx } from "clsx";
import { Plus } from "lucide-react";
import { type CSSProperties, useMemo, useState } from "react";

import { useUi } from "@/app/providers";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { inputClass } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import {
  cleanAmountInput,
  formatUsd,
  handleOf,
  parseUsd,
  usdInputValue,
} from "@/lib/client/format";
import { useBalances, useResetOnOpen, useTx, useWallet } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import { acceptsMoney, moneyRule } from "@/lib/client/posts";
import type { PostDto } from "@/lib/shared/types";
import { contribute } from "@/lib/solana/actions";

const QUICK_AMOUNTS = ["1", "5", "20", "50"];
const MIN_AMOUNT = 10_000n; // 0.01 USDC, enforced by the program

type Props = {
  post: PostDto | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Auction option to preselect; `-1` starts with "add your own option". */
  initialOption?: number;
  onDone?: (signature: string) => void;
};

/**
 * The one place where money goes into a post. Shows what will happen to the funds in plain
 * words before the wallet prompt, and never changes the name of the action along the way.
 */
export function ContributeSheet({ post, open, onOpenChange, initialOption, onDone }: Props) {
  const { address } = useWallet();
  const { openWallet } = useUi();
  const balances = useBalances(open ? address : undefined);
  const tx = useTx();
  const t = useT();

  const [amountText, setAmountText] = useState("5");
  const [option, setOption] = useState<number | null>(null);
  const [newLabel, setNewLabel] = useState("");
  const [addingOption, setAddingOption] = useState(false);

  // The form starts clean each time the sheet opens for a post.
  useResetOnOpen(open, () => {
    const adding = initialOption === -1;
    setOption(adding ? null : (initialOption ?? null));
    setAddingOption(adding);
    setNewLabel("");
    const minimum = post?.auction
      ? BigInt(adding ? post.auction.newOptionMin : post.auction.minContribution)
      : 0n;
    setAmountText((current) =>
      (parseUsd(current) ?? 0n) < minimum ? usdInputValue(minimum) : current,
    );
  });

  const auction = post?.auction;
  const amount = parseUsd(amountText);

  const problem = useMemo((): string | null => {
    if (!post) return null;
    if (!acceptsMoney(post)) return t.contribute.closed;
    if (address && address === post.creator) return t.contribute.ownPost;
    if (amount === null || amount === 0n) return t.common.enterAmount;
    const minimum = auction
      ? BigInt(addingOption ? auction.newOptionMin : auction.minContribution)
      : MIN_AMOUNT;
    if (amount < minimum) {
      return addingOption
        ? t.contribute.newOptionMinimum(formatUsd(minimum))
        : t.common.minimum(formatUsd(minimum));
    }
    if (auction) {
      if (addingOption) {
        const label = newLabel.trim();
        if (!label) return t.contribute.nameOption;
        if (new TextEncoder().encode(label).length > 32) return t.contribute.nameTooLong;
        if (auction.options.some((existing) => existing.label === label)) {
          return t.contribute.duplicate;
        }
      } else if (option === null) {
        return t.contribute.pickOption;
      }
    }
    if (balances.data && amount > balances.data.usdc) {
      return t.common.lowBalance(formatUsd(balances.data.usdc));
    }
    return null;
  }, [post, address, amount, auction, addingOption, newLabel, option, balances.data, t]);

  if (!post) return null;

  const submit = async () => {
    if (!address) return openWallet();
    if (problem || amount === null) return;
    const target = auction
      ? addingOption
        ? { index: auction.options.length, newLabel: newLabel.trim() }
        : { index: option! }
      : undefined;
    const signature = await tx.send(
      (signer) =>
        contribute(
          signer,
          { address: toAddress(post.address), creator: toAddress(post.creator) },
          amount,
          target,
        ),
      {
        pending: t.contribute.sending(formatUsd(amount)),
        success: t.contribute.sent(formatUsd(amount), handleOf(post.author)),
        successDescription:
          post.kind === "ask" && post.fundingMode === "keepWhatYouRaise"
            ? t.common.confirmedOnDevnet
            : t.contribute.heldInEscrow,
        invalidate: [["post", post.address], ["feed"], ["supporters", post.address], ["support"]],
      },
    );
    if (signature) {
      onOpenChange(false);
      onDone?.(signature);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t.contribute.titles[post.kind]}
      description={post.title}
      footer={
        <div>
          {problem && address ? (
            <p className="mb-3 text-[13px] text-warn" role="status">
              {problem}
            </p>
          ) : null}
          <Button
            full
            size="lg"
            loading={tx.pending}
            disabled={Boolean(address) && Boolean(problem)}
            onClick={submit}
          >
            {address ? t.common.send(amount ? formatUsd(amount) : null) : t.common.connectWallet}
          </Button>
          <p className="mt-3 text-[12px] leading-snug text-faint">{t.contribute.feeNote}</p>
        </div>
      }
    >
      {auction ? (
        <fieldset className="mb-6">
          <legend className="mb-2 text-[13px] font-semibold">{t.contribute.option}</legend>
          <div className="flex flex-col gap-1.5" role="radiogroup">
            {auction.options.map((entry, index) => {
              const selected = !addingOption && option === index;
              return (
                <button
                  key={entry.label}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    setAddingOption(false);
                    setOption(index);
                  }}
                  className={clsx(
                    "pressable flex h-12 items-center justify-between gap-3 border px-4 text-left outline-none focus-visible:border-white",
                    selected ? "border-white bg-white text-black" : "border-line-strong bg-bg",
                  )}
                >
                  <span className="truncate font-semibold">{entry.label}</span>
                  <span className={clsx("nums shrink-0 text-[13px]", selected ? "text-black/70" : "text-muted")}>
                    {formatUsd(entry.amount, { compact: true })}
                  </span>
                </button>
              );
            })}
            {auction.allowViewerOptions && auction.options.length < 16 ? (
              addingOption ? (
                <div>
                  <input
                    autoFocus
                    value={newLabel}
                    onChange={(event) => setNewLabel(event.target.value)}
                    placeholder={t.contribute.yourOption}
                    maxLength={32}
                    autoComplete="off"
                    enterKeyHint="done"
                    className={inputClass}
                    aria-label={t.contribute.newOptionAria}
                  />
                  <p className="mt-2 text-[13px] text-muted">
                    {t.contribute.newOptionsStart(formatUsd(auction.newOptionMin))}
                  </p>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setAddingOption(true);
                    setOption(null);
                    const minimum = BigInt(auction.newOptionMin);
                    if ((parseUsd(amountText) ?? 0n) < minimum) {
                      setAmountText(usdInputValue(minimum));
                    }
                  }}
                  className="pressable flex h-12 items-center gap-2 border border-dashed border-line-strong px-4 text-left font-semibold text-muted outline-none hover:text-ink focus-visible:border-white"
                >
                  <Plus className="size-4" aria-hidden />
                  {t.contribute.addOwn}
                </button>
              )
            ) : null}
          </div>
        </fieldset>
      ) : null}

      <label htmlFor="contribute-amount" className="mb-2 block text-[13px] font-semibold">
        {t.common.amount}
      </label>
      <div className="flex items-center border border-line-strong bg-bg focus-within:border-white">
        <span className="stat pl-4 text-4xl text-muted" aria-hidden>
          $
        </span>
        <input
          id="contribute-amount"
          value={amountText}
          onChange={(event) => setAmountText(cleanAmountInput(event.target.value))}
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="done"
          className="stat w-full min-w-0 bg-transparent px-2 py-3 !text-4xl outline-none"
          style={{ fontSize: 36 } as CSSProperties}
        />
        <span className="pr-4 text-[13px] text-muted">USDC</span>
      </div>
      <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
        {QUICK_AMOUNTS.map((value) => (
          <Chip key={value} selected={amountText === value} onClick={() => setAmountText(value)}>
            ${value}
          </Chip>
        ))}
        {balances.data ? (
          <span className="ml-auto shrink-0 self-center text-[13px] text-muted">
            {t.common.balance} <span className="nums text-ink">{formatUsd(balances.data.usdc)}</span>
          </span>
        ) : null}
      </div>

      <div className="mt-6 border-l-2 border-green pl-4">
        <p className="text-[13px] font-semibold">{t.common.yourMoney}</p>
        <p className="mt-1 text-[14px] leading-relaxed text-muted">{moneyRule(t, post)}</p>
      </div>
    </Sheet>
  );
}
