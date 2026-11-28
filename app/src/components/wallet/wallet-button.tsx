"use client";

import { Wallet } from "lucide-react";

import { useUi } from "@/app/providers";
import { Button } from "@/components/ui/button";
import { formatUsd, shortAddress } from "@/lib/client/format";
import { useBalances, useWallet } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";

/**
 * Header control: "Connect wallet", or the balance and address once connected. Both are
 * outlines: the header never competes with the action of the page below it.
 */
export function WalletButton() {
  const { address, ready } = useWallet();
  const { openWallet } = useUi();
  const balances = useBalances(address);
  const t = useT();

  // Keep the header quiet while the wallet plugin restores a previous connection.
  if (!ready) return <div className="h-9 w-28" aria-hidden />;

  if (!address) {
    return (
      <Button
        size="sm"
        variant="secondary"
        onClick={openWallet}
        icon={<Wallet className="size-4" aria-hidden />}
      >
        {t.common.connectWallet}
      </Button>
    );
  }

  return (
    <button
      type="button"
      onClick={openWallet}
      className="pressable flex h-9 items-center gap-2.5 rounded-full border border-line pr-3.5 pl-3 text-[13px] hover:border-line-strong hover:bg-white/5"
      // A short address (none in streamer mode), as on the button itself.
      aria-label={t.wallet.buttonAria(shortAddress(address))}
    >
      <span className="size-1.5 shrink-0 rounded-full bg-green" aria-hidden />
      <span className="nums font-medium whitespace-nowrap text-ink">
        {balances.data ? formatUsd(balances.data.usdc, { compact: true }) : "…"}
      </span>
      <span className="h-3.5 w-px shrink-0 bg-line-strong max-[359px]:hidden" aria-hidden />
      <span className="font-mono text-[12px] whitespace-nowrap text-muted max-[359px]:hidden">{shortAddress(address, 3)}</span>
    </button>
  );
}
