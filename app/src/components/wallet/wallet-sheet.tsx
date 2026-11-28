"use client";

/* eslint-disable @next/next/no-img-element */
import {
  useConnect,
  useConnectedWallet,
  useSelectAccount,
} from "@solana/kit-plugin-wallet/react";
import { ChevronRight, Droplets, LogOut, Settings, UserRound } from "lucide-react";
import { toast } from "sonner";

import { useUi } from "@/app/providers";
import { Button } from "@/components/ui/button";
import { figureSize } from "@/components/ui/figure";
import { AddressPill } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import { AppLink as Link } from "@/components/ui/sensitive";
import { DEMO_WALLET_NAME } from "@/lib/client/demo-wallet";
import { describeError } from "@/lib/client/errors";
import { formatSol, formatUsd, handleOf, shortAddress } from "@/lib/client/format";
import { useBalances, useDisconnectWallet, useMyProfile, useWallet } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";

const INSTALL_LINKS = [
  { name: "Phantom", href: "https://phantom.com/download" },
  { name: "Solflare", href: "https://solflare.com/download" },
  { name: "Backpack", href: "https://backpack.app/download" },
];

export function WalletSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { client, address, walletName, wallets, status } = useWallet();
  const { dispatchAsync: connect, isRunning: connecting } = useConnect(client);
  const disconnect = useDisconnectWallet();
  const { openSettings } = useUi();
  const connected = useConnectedWallet(client);
  const selectAccount = useSelectAccount(client);
  const balances = useBalances(open ? address : undefined);
  const profile = useMyProfile();
  const t = useT();

  const onConnect = async (wallet: (typeof wallets)[number]) => {
    try {
      await connect(wallet);
      onOpenChange(false);
    } catch (error) {
      if ((error as Error).name === "AbortError") return;
      toast.error(t.wallet.couldNotConnect(wallet.name), { description: describeError(error) });
    }
  };

  const onDisconnect = async () => {
    try {
      await disconnect();
    } finally {
      onOpenChange(false);
    }
  };

  const onSettings = () => {
    onOpenChange(false);
    openSettings();
  };

  if (address) {
    const username = profile.data?.username;
    return (
      <Sheet
        open={open}
        onOpenChange={onOpenChange}
        title={t.wallet.title}
        description={t.wallet.connectedWith(walletName ?? "")}
      >
        <AddressPill value={address} className="text-[15px]" />

        {connected && connected.wallet.accounts.length > 1 ? (
          <div className="mt-4">
            <p className="eyebrow mb-2.5 text-faint">{t.wallet.account}</p>
            <div className="flex gap-2" role="radiogroup" aria-label={t.wallet.account}>
              {connected.wallet.accounts.map((account, index) => {
                const selected = account.address === address;
                return (
                  <button
                    key={account.address}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => selectAccount(account)}
                    className={
                      selected
                        ? "pressable min-w-0 flex-1 rounded-lg border border-white bg-white px-3 py-2 text-left text-black"
                        : "pressable min-w-0 flex-1 rounded-lg border border-line-strong bg-white/4 px-3 py-2 text-left hover:border-white/40"
                    }
                  >
                    <span className="block truncate text-[13px] font-medium">
                      {account.label ?? t.wallet.accountNumber(index + 1)}
                    </span>
                    <span className="block font-mono text-[12px] opacity-70">
                      {shortAddress(account.address, 3)}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[12px] leading-snug text-faint">
              {t.wallet.switchHint}
            </p>
          </div>
        ) : null}

        <dl className="cells mt-5 grid-cols-2 border-y border-line [--cell-bg:var(--color-elev)]">
          {[
            { label: t.common.usdcDevnet, value: balances.data ? formatUsd(balances.data.usdc) : "—" },
            { label: t.common.solForFees, value: balances.data ? formatSol(balances.data.sol) : "—" },
          ].map((balance, index) => (
            <div key={balance.label} className={index === 0 ? "py-4 pr-4" : "py-4 pl-4"}>
              {/* A size container: a long balance gets smaller instead of leaving its cell. */}
              <div className="[container-type:inline-size]">
                <dt className="eyebrow text-faint">{balance.label}</dt>
                <dd className="stat mt-2 text-3xl" style={figureSize(balance.value, 30, 96, 18)}>
                  {balance.value}
                </dd>
              </div>
            </div>
          ))}
        </dl>

        <nav className="mt-4 flex flex-col">
          <SheetLink
            href={username ? `/u/${username}` : `/u/${address}`}
            icon={<UserRound className="size-5" aria-hidden />}
            label={t.wallet.yourProfile}
            hint={username ? handleOf({ username, wallet: address }) : t.wallet.claimHint}
            onNavigate={() => onOpenChange(false)}
          />
          <SheetLink
            href="/faucet"
            icon={<Droplets className="size-5" aria-hidden />}
            label={t.wallet.getTestFunds}
            hint={t.wallet.faucetHint}
            onNavigate={() => onOpenChange(false)}
          />
          <button type="button" onClick={onSettings} className={SHEET_ROW}>
            <span className="text-muted">
              <Settings className="size-5" aria-hidden />
            </span>
            <span className="flex-1">
              <span className="block font-medium">{t.common.settings}</span>
              <span className="block text-[13px] text-muted">{t.wallet.settingsHint}</span>
            </span>
            <ChevronRight className="size-5 text-muted" aria-hidden />
          </button>
        </nav>

        <Button
          variant="ghost"
          size="sm"
          className="mt-4 -ml-4"
          icon={<LogOut className="size-4" aria-hidden />}
          onClick={onDisconnect}
        >
          {t.wallet.disconnect}
        </Button>
      </Sheet>
    );
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t.wallet.connectTitle}
      description={t.wallet.connectDescription}
    >
      {status === "pending" || status === "reconnecting" ? (
        <p className="py-6 text-muted">{t.wallet.looking}</p>
      ) : wallets.length === 0 ? (
        <div>
          <p className="text-[15px] leading-relaxed text-muted">
            {t.wallet.noneFound}
          </p>
          <ul className="mt-4 flex flex-col">
            {INSTALL_LINKS.map((link) => (
              <li key={link.name}>
                <a
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="pressable flex items-center justify-between border-b border-line py-4 font-medium focus-visible:-outline-offset-2"
                >
                  {t.wallet.get(link.name)}
                  <ChevronRight className="size-5 text-muted" aria-hidden />
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <ul className="flex flex-col">
          {wallets.map((wallet) => (
            <li key={wallet.name}>
              <button
                type="button"
                disabled={connecting}
                onClick={() => onConnect(wallet)}
                className="pressable flex w-full items-center gap-4 border-b border-line py-4 text-left focus-visible:-outline-offset-2 disabled:opacity-50"
              >
                <img src={wallet.icon} alt="" width={36} height={36} className="size-9 rounded-lg" />
                <span className="flex-1">
                  <span className="block text-[17px] font-medium">{wallet.name}</span>
                  {wallet.name === DEMO_WALLET_NAME ? (
                    <span className="block text-[13px] text-muted">
                      {t.wallet.demoHint}
                    </span>
                  ) : null}
                </span>
                <ChevronRight className="size-5 text-muted" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

const SHEET_ROW =
  "pressable flex w-full items-center gap-4 border-b border-line py-4 text-left focus-visible:-outline-offset-2";

function SheetLink({
  href,
  icon,
  label,
  hint,
  onNavigate,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  hint: string;
  onNavigate: () => void;
}) {
  return (
    <Link href={href} onClick={onNavigate} className={SHEET_ROW}>
      <span className="text-muted">{icon}</span>
      <span className="flex-1">
        <span className="block font-medium">{label}</span>
        <span className="block text-[13px] text-muted">{hint}</span>
      </span>
      <ChevronRight className="size-5 text-muted" aria-hidden />
    </Link>
  );
}
