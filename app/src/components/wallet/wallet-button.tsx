"use client";

import { Wallet } from "lucide-react";

import { useUi } from "@/app/providers";
import { Button } from "@/components/ui/button";
import { formatUsd, shortAddress } from "@/lib/client/format";
import { useBalances, useWallet } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";

/** Header control: "Connect wallet", or the balance and address once connected. */
export function WalletButton() {
  const { address, ready } = useWallet();
  const { openWallet } = useUi();
  const balances = useBalances(address);
  const t = useT();

  // Keep the header quiet while the wallet plugin restores a previous connection.
  if (!ready) return <div className="h-9 w-28" aria-hidden />;

  if (!address) {
    return (
      <Button size="sm" onClick={openWallet} icon={<Wallet className="size-4" aria-hidden />}>
        {t.common.connectWallet}
      </Button>
    );
  }

  return (
    <button
      type="button"
      onClick={openWallet}
      className="slant pressable flex h-9 items-center gap-2.5 bg-elev-2 px-4 text-[13px] outline-none [--slant-h:2.25rem] focus-visible:shadow-[inset_0_0_0_2px_#fff]"
      aria-label={t.wallet.buttonAria(address)}
    >
      <span className="nums font-bold text-ink">
        {balances.data ? formatUsd(balances.data.usdc, { compact: true }) : "…"}
      </span>
      <span className="font-mono text-muted">{shortAddress(address, 3)}</span>
    </button>
  );
}
