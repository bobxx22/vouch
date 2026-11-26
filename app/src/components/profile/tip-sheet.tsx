"use client";

import { address as toAddress } from "@solana/kit";
import { type CSSProperties, useMemo, useState } from "react";

import { useUi } from "@/app/providers";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Sheet } from "@/components/ui/sheet";
import { formatUsd, handleOf, parseUsd, usdInputValue } from "@/lib/client/format";
import { useBalances, useResetOnOpen, useTx, useWallet } from "@/lib/client/hooks";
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
  const [amountText, setAmountText] = useState("5");

  useResetOnOpen(open, () => {
    if (suggested && suggested > 0n) setAmountText(usdInputValue(suggested));
  });

  const amount = parseUsd(amountText);

  const problem = useMemo((): string | null => {
    if (!creator) return null;
    if (!creatorOnChain) {
      return `${handleOf(creator)} has not claimed a username yet, so tips can't be counted for them.`;
    }
    if (address && address === creator.wallet) return "You can't tip yourself.";
    if (amount === null || amount === 0n) return "Enter an amount.";
    if (amount < MIN_AMOUNT) return `The minimum is ${formatUsd(MIN_AMOUNT)}.`;
    if (balances.data && amount > balances.data.usdc) {
      return `You have ${formatUsd(balances.data.usdc)}. Get more test USDC on the Faucet page.`;
    }
    return null;
  }, [creator, creatorOnChain, address, amount, balances.data]);

  if (!creator) return null;

  const submit = async () => {
    if (!address) return openWallet();
    if (problem || amount === null) return;
    const signature = await tx.send((signer) => tip(signer, toAddress(creator.wallet), amount), {
      pending: `Sending ${formatUsd(amount)}…`,
      success: `${formatUsd(amount)} sent to ${handleOf(creator)}`,
      successDescription: "Paid straight to their wallet on Solana devnet",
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
      title={`Tip ${handleOf(creator)}`}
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
            {address ? `Send ${amount ? formatUsd(amount) : ""}`.trim() : "Connect wallet"}
          </Button>
          <p className="mt-3 text-[12px] leading-snug text-faint">
            Network fee under $0.01, paid in SOL. Your first tip to a creator also sets aside about
            0.0012 SOL for the on-chain record of your support.
          </p>
        </div>
      }
    >
      <label htmlFor="tip-amount" className="mb-2 block text-[13px] font-semibold">
        Amount
      </label>
      <div className="flex items-center border border-line-strong bg-bg focus-within:border-white">
        <span className="stat pl-4 text-4xl text-muted" aria-hidden>
          $
        </span>
        <input
          id="tip-amount"
          value={amountText}
          onChange={(event) => setAmountText(event.target.value.replace(/[^\d.]/g, ""))}
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="done"
          className="stat w-full min-w-0 bg-transparent px-2 py-3 outline-none"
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
            Balance <span className="nums text-ink">{formatUsd(balances.data.usdc)}</span>
          </span>
        ) : null}
      </div>

      <div className="mt-6 border-l-2 border-green pl-4">
        <p className="text-[13px] font-semibold">What happens to your money</p>
        <p className="mt-1 text-[14px] leading-relaxed text-muted">
          A tip is not held in escrow: it lands in {handleOf(creator)}&apos;s wallet in the same
          transaction and can&apos;t be taken back. The program adds it to your lifetime support
          of this creator, which is the number their supporter-only stories check.
        </p>
      </div>
    </Sheet>
  );
}
