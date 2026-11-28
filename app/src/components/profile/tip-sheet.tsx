"use client";

import { address as toAddress } from "@solana/kit";
import { type CSSProperties, useMemo, useState } from "react";

import { useUi } from "@/app/providers";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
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
import type { AuthorDto } from "@/lib/shared/types";
import { tip } from "@/lib/solana/actions";

const QUICK_AMOUNTS = ["1", "5", "20", "50"];
const MIN_AMOUNT = 10_000n; // 0.01 USDC, enforced by the program

type Props = {
  creator: AuthorDto | null;
  /** Tips need the creator's on-chain profile: that is where the totals are counted. */
  creatorOnChain: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Amount to start with, base units (for "tip $3 to unlock"). */
  suggested?: bigint;
  /** Extra line above the amount, e.g. what the tip unlocks. */
  reason?: string;
  onDone?: (signature: string, amount: bigint) => void;
};

/**
 * Sends USDC straight to a creator's wallet. The program adds the amount to the
 * (creator, supporter) total on-chain, which is what supporter-only stories check.
 */
export function TipSheet({
  creator,
  creatorOnChain,
  open,
  onOpenChange,
  suggested,
  reason,
  onDone,
}: Props) {
  const { address } = useWallet();
  const { openWallet } = useUi();
  const balances = useBalances(open ? address : undefined);
  const tx = useTx();
  const t = useT();
  const [amountText, setAmountText] = useState("5");

  useResetOnOpen(open, () => {
    if (suggested && suggested > 0n) setAmountText(usdInputValue(suggested));
  });

  const amount = parseUsd(amountText);

  const problem = useMemo((): string | null => {
    if (!creator) return null;
    if (!creatorOnChain) {
      return t.tip.noProfile(handleOf(creator));
    }
    if (address && address === creator.wallet) return t.tip.self;
    if (amount === null || amount === 0n) return t.common.enterAmount;
    if (amount < MIN_AMOUNT) return t.common.minimum(formatUsd(MIN_AMOUNT));
    if (balances.data && amount > balances.data.usdc) {
      return t.common.lowBalance(formatUsd(balances.data.usdc));
    }
    return null;
  }, [creator, creatorOnChain, address, amount, balances.data, t]);

  if (!creator) return null;

  const submit = async () => {
    if (!address) return openWallet();
    if (problem || amount === null) return;
    const signature = await tx.send((signer) => tip(signer, toAddress(creator.wallet), amount), {
      pending: t.contribute.sending(formatUsd(amount)),
      success: t.contribute.sent(formatUsd(amount), handleOf(creator)),
      successDescription: t.tip.paidStraight,
      invalidate: [["profile"], ["support"], ["stories"], ["story-tray"]],
    });
    if (signature) {
      onOpenChange(false);
      onDone?.(signature, amount);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t.tip.title(handleOf(creator))}
      description={reason}
      footer={
        <div>
          {problem && (address || !creatorOnChain) ? (
            <p className="mb-3 text-[13px] text-warn" role="status">
              {problem}
            </p>
          ) : null}
          <Button
            full
            size="lg"
            loading={tx.pending}
            disabled={(Boolean(address) && Boolean(problem)) || !creatorOnChain}
            onClick={submit}
          >
            {address ? t.common.send(amount ? formatUsd(amount) : null) : t.common.connectWallet}
          </Button>
          <p className="mt-3 text-[12px] leading-snug text-faint">{t.tip.feeNote}</p>
        </div>
      }
    >
      <label htmlFor="tip-amount" className="mb-2 block text-[13px] font-medium">
        {t.common.amount}
      </label>
      <div className="flex items-center rounded-xl border border-line-strong bg-white/4 transition-colors duration-200 focus-within:border-white/70">
        <span className="stat pl-4 text-4xl font-normal text-faint" aria-hidden>
          $
        </span>
        <input
          id="tip-amount"
          value={amountText}
          onChange={(event) => setAmountText(cleanAmountInput(event.target.value))}
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="done"
          className="stat w-full min-w-0 bg-transparent px-2 py-3 outline-none"
          style={{ fontSize: 36 } as CSSProperties}
        />
        <span className="eyebrow pr-4 text-faint">USDC</span>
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

      <div className="mt-6 border-t border-line pt-5">
        <p className="eyebrow flex items-center gap-2 text-faint">
          <span className="size-1.5 shrink-0 rounded-full bg-green" aria-hidden />
          {t.common.yourMoney}
        </p>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">{t.tip.rule(handleOf(creator))}</p>
      </div>
    </Sheet>
  );
}
