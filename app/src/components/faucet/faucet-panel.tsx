"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { useUi } from "@/app/providers";
import { Button } from "@/components/ui/button";
import { AddressPill } from "@/components/ui/misc";
import { api, ApiClientError } from "@/lib/client/api";
import { formatSol, formatUsd } from "@/lib/client/format";
import { useBalances, useTx, useWallet } from "@/lib/client/hooks";
import { claimFaucet } from "@/lib/solana/actions";
import { explorerTxUrl, USDC_MINT } from "@/lib/solana/deployment";

/** Wallets below this cannot pay for a transaction themselves. */
const MIN_SOL_TO_SELF_CLAIM = 3_000_000n;

export function FaucetPanel() {
  const { address, ready } = useWallet();
  const { openWallet } = useUi();
  const balances = useBalances(address);
  const queryClient = useQueryClient();
  const tx = useTx();
  const [sponsoring, setSponsoring] = useState(false);

  const refreshBalances = () => {
    void queryClient.invalidateQueries({ queryKey: ["balances"] });
    setTimeout(() => void queryClient.invalidateQueries({ queryKey: ["balances"] }), 3000);
  };

  /** Sponsored claim: the server pays the fee and tops up SOL; the wallet signs nothing. */
  const claimSponsored = async () => {
    if (!address) return openWallet();
    setSponsoring(true);
    const id = toast.loading("Sending test funds…");
    try {
      const result = await api.faucet(address);
      const sol = BigInt(result.sol);
      const usdc = BigInt(result.usdc);
      // While the USDC cooldown runs, a wallet that is out of SOL still gets its top-up.
      const title =
        usdc > 0n ? `${formatUsd(usdc)} test USDC sent` : `${formatSol(sol)} SOL sent for fees`;
      const description =
        usdc === 0n
          ? `More test USDC in ${Math.ceil(result.usdcWaitSecs / 60)} min`
          : sol > 0n
            ? `Plus ${formatSol(sol)} SOL for fees`
            : "Confirmed on Solana devnet";
      toast.success(title, {
        id,
        description,
        action: {
          label: "Explorer",
          onClick: () => window.open(explorerTxUrl(result.signature), "_blank", "noopener"),
        },
      });
      refreshBalances();
    } catch (error) {
      const message =
        error instanceof ApiClientError ? error.message : "The faucet did not answer. Try again.";
      toast.error("No funds sent", { id, description: message });
    } finally {
      setSponsoring(false);
    }
  };

  /** Self-paid claim: the same on-chain faucet instruction, signed by the user's wallet. */
  const claimWithWallet = () =>
    tx.send((signer) => claimFaucet(signer, signer.address), {
      pending: "Claiming test USDC…",
      success: "Test USDC claimed",
    });

  const canSelfClaim = (balances.data?.sol ?? 0n) >= MIN_SOL_TO_SELF_CLAIM;

  return (
    <div className="mx-auto max-w-2xl py-4 lg:py-10">
      <h1 className="display text-[44px] sm:text-6xl">
        Test money,
        <br />
        <span className="text-gradient">on the house.</span>
      </h1>
      <p className="mt-5 max-w-lg text-[17px] leading-relaxed text-muted">
        Vouch runs on Solana devnet. Take 1,000 test USDC and a little SOL for fees, then back a
        post, make a promise or spin a wheel. None of it is real money.
      </p>

      <div className="mt-8 border border-line bg-section">
        {address ? (
          <>
            <dl className="grid grid-cols-2 gap-px bg-line">
              <div className="bg-section p-5">
                <dt className="text-[13px] text-muted">USDC (devnet)</dt>
                <dd className="stat mt-2 text-4xl sm:text-5xl">
                  {balances.data ? formatUsd(balances.data.usdc) : "—"}
                </dd>
              </div>
              <div className="bg-section p-5">
                <dt className="text-[13px] text-muted">SOL for fees</dt>
                <dd className="stat mt-2 text-4xl sm:text-5xl">
                  {balances.data ? formatSol(balances.data.sol) : "—"}
                </dd>
              </div>
            </dl>
            <div className="flex flex-col gap-3 border-t border-line p-5 sm:flex-row sm:items-center">
              <Button size="lg" loading={sponsoring} onClick={claimSponsored}>
                Get test funds
              </Button>
              {canSelfClaim ? (
                <Button variant="ghost" loading={tx.pending} onClick={claimWithWallet}>
                  Or claim with my wallet
                </Button>
              ) : null}
            </div>
          </>
        ) : (
          <div className="flex flex-col items-start gap-4 p-5">
            <p className="text-[15px] text-muted">
              {ready
                ? "Connect a wallet and the faucet sends funds straight to it. You sign nothing."
                : "Looking for your wallet…"}
            </p>
            <Button size="lg" onClick={openWallet} disabled={!ready}>
              Connect wallet
            </Button>
          </div>
        )}
      </div>

      <dl className="mt-8 grid grid-cols-1 gap-6 text-[15px] sm:grid-cols-3">
        <div>
          <dt className="font-semibold">1,000 USDC per claim</dt>
          <dd className="mt-1 text-muted">Minted by the program itself. One claim per wallet every 10 minutes.</dd>
        </div>
        <div>
          <dt className="font-semibold">SOL when you have none</dt>
          <dd className="mt-1 text-muted">
            Wallets that run low get 0.02 SOL for fees and account rent. Come back any time you
            run out.
          </dd>
        </div>
        <div>
          <dt className="font-semibold">The token</dt>
          <dd className="mt-1 text-muted">
            A devnet test mint with 6 decimals.
            <AddressPill value={USDC_MINT} className="mt-1 flex" />
          </dd>
        </div>
      </dl>
    </div>
  );
}
