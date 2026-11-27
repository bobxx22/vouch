"use client";

/* eslint-disable @next/next/no-img-element */
import {
  useConnect,
  useConnectedWallet,
  useSelectAccount,
} from "@solana/kit-plugin-wallet/react";
import { ChevronRight, Droplets, LogOut, Settings, UserRound } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";

import { useUi } from "@/app/providers";
import { Button } from "@/components/ui/button";
import { AddressPill } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import { DEMO_WALLET_NAME } from "@/lib/client/demo-wallet";
import { describeError } from "@/lib/client/errors";
import { formatSol, formatUsd, shortAddress } from "@/lib/client/format";
import { useBalances, useDisconnectWallet, useMyProfile, useWallet } from "@/lib/client/hooks";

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

  const onConnect = async (wallet: (typeof wallets)[number]) => {
    try {
      await connect(wallet);
      onOpenChange(false);
    } catch (error) {
      if ((error as Error).name === "AbortError") return;
      toast.error(`Could not connect ${wallet.name}`, { description: describeError(error) });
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
      <Sheet open={open} onOpenChange={onOpenChange} title="Your wallet" description={`Connected with ${walletName} on devnet.`}>
        <AddressPill value={address} className="text-[15px]" />

        {connected && connected.wallet.accounts.length > 1 ? (
          <div className="mt-4">
            <p className="mb-2 text-[13px] font-semibold">Account</p>
            <div className="flex gap-2" role="radiogroup" aria-label="Account">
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
                        ? "pressable flex-1 border border-white bg-white px-3 py-2 text-left text-black outline-none"
                        : "pressable flex-1 border border-line-strong px-3 py-2 text-left outline-none hover:border-white/60 focus-visible:border-white"
                    }
                  >
                    <span className="block text-[13px] font-bold">{account.label ?? `Account ${index + 1}`}</span>
                    <span className="block font-mono text-[12px] opacity-70">
                      {shortAddress(account.address, 3)}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[12px] leading-snug text-faint">
              Switch accounts to play both sides: publish with one, support with another.
            </p>
          </div>
        ) : null}

        <dl className="mt-5 grid grid-cols-2 gap-px bg-line">
          <div className="bg-elev py-4 pr-4">
            <dt className="text-[12px] text-muted">USDC (devnet)</dt>
            <dd className="stat mt-1 text-3xl">
              {balances.data ? formatUsd(balances.data.usdc) : "—"}
            </dd>
          </div>
          <div className="bg-elev py-4 pl-4">
            <dt className="text-[12px] text-muted">SOL for fees</dt>
            <dd className="stat mt-1 text-3xl">
              {balances.data ? formatSol(balances.data.sol) : "—"}
            </dd>
          </div>
        </dl>

        <nav className="mt-4 flex flex-col">
          <SheetLink
            href={username ? `/u/${username}` : `/u/${address}`}
            icon={<UserRound className="size-5" aria-hidden />}
            label="Your profile"
            hint={username ? `@${username}` : "Claim a username to start posting"}
            onNavigate={() => onOpenChange(false)}
          />
          <SheetLink
            href="/faucet"
            icon={<Droplets className="size-5" aria-hidden />}
            label="Get test funds"
            hint="Free devnet USDC and SOL"
            onNavigate={() => onOpenChange(false)}
          />
          <button type="button" onClick={onSettings} className={SHEET_ROW}>
            <span className="text-muted">
              <Settings className="size-5" aria-hidden />
            </span>
            <span className="flex-1">
              <span className="block font-semibold">Settings</span>
              <span className="block text-[13px] text-muted">
                Appearance, sound, session and your data
              </span>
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
          Disconnect
        </Button>
      </Sheet>
    );
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Connect a wallet"
      description="Your wallet signs every payment. Vouch never holds your keys, and everything here runs on Solana devnet with test money."
    >
      {status === "pending" || status === "reconnecting" ? (
        <p className="py-6 text-muted">Looking for wallets…</p>
      ) : wallets.length === 0 ? (
        <div>
          <p className="text-[15px] leading-relaxed text-muted">
            No Solana wallet found in this browser. Install one, then reload this page.
          </p>
          <ul className="mt-4 flex flex-col">
            {INSTALL_LINKS.map((link) => (
              <li key={link.name}>
                <a
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="pressable flex items-center justify-between border-b border-line py-4 font-semibold"
                >
                  Get {link.name}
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
                className="pressable flex w-full items-center gap-4 border-b border-line py-4 text-left outline-none focus-visible:bg-white/5 disabled:opacity-50"
              >
                <img src={wallet.icon} alt="" width={36} height={36} className="size-9" />
                <span className="flex-1">
                  <span className="block text-[17px] font-semibold">{wallet.name}</span>
                  {wallet.name === DEMO_WALLET_NAME ? (
                    <span className="block text-[13px] text-muted">
                      No install needed. Three throw-away devnet accounts in this browser.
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
  "pressable flex w-full items-center gap-4 border-b border-line py-4 text-left outline-none focus-visible:bg-white/5";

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
        <span className="block font-semibold">{label}</span>
        <span className="block text-[13px] text-muted">{hint}</span>
      </span>
      <ChevronRight className="size-5 text-muted" aria-hidden />
    </Link>
  );
}
