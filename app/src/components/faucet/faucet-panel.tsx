"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { useUi } from "@/app/providers";
import { Button } from "@/components/ui/button";
import { ShaderBackdrop } from "@/components/ui/shader-backdrop";
import { figureSize } from "@/components/ui/figure";
import { AddressPill } from "@/components/ui/misc";
import { isStreamer } from "@/lib/client/streamer";
import { api } from "@/lib/client/api";
import { apiErrorMessage } from "@/lib/client/errors";
import { formatSol, formatUsd } from "@/lib/client/format";
import { useBalances, useTx, useWallet } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import { claimFaucet } from "@/lib/solana/actions";
import { explorerTxUrl, USDC_MINT } from "@/lib/solana/deployment";
import { IS_TEST_NETWORK } from "@/lib/solana/deployment";

/** Wallets below this cannot pay for a transaction themselves. */
const MIN_SOL_TO_SELF_CLAIM = 3_000_000n;

export function FaucetPanel() {
  const { address, ready } = useWallet();
  const { openWallet } = useUi();
  const balances = useBalances(address);
  const queryClient = useQueryClient();
  const tx = useTx();
  const t = useT();
  const fc = t.faucet;
  const [sponsoring, setSponsoring] = useState(false);

  const refreshBalances = () => {
    void queryClient.invalidateQueries({ queryKey: ["balances"] });
    setTimeout(() => void queryClient.invalidateQueries({ queryKey: ["balances"] }), 3000);
  };

  /** Sponsored claim: the server pays the fee and tops up SOL; the wallet signs nothing. */
  const claimSponsored = async () => {
    if (!address) return openWallet();
    setSponsoring(true);
    const id = toast.loading(fc.sending);
    try {
      const result = await api.faucet(address);
      const sol = BigInt(result.sol);
      const usdc = BigInt(result.usdc);
      // While the USDC cooldown runs, a wallet that is out of SOL still gets its top-up.
      const title =
        usdc > 0n ? fc.usdcSent(formatUsd(usdc)) : fc.solSent(formatSol(sol));
      const description =
        usdc === 0n
          ? fc.moreIn(Math.ceil(result.usdcWaitSecs / 60))
          : sol > 0n
            ? fc.plusSol(formatSol(sol))
            : t.common.confirmed;
      toast.success(title, {
        id,
        description,
        // In streamer mode the transaction would show the wallet that received the funds.
        action: isStreamer()
          ? undefined
          : {
              label: t.common.explorer,
              onClick: () => window.open(explorerTxUrl(result.signature), "_blank", "noopener"),
            },
      });
      refreshBalances();
    } catch (error) {
      toast.error(fc.nothingSent, { id, description: apiErrorMessage(error, fc.noAnswer) });
    } finally {
      setSponsoring(false);
    }
  };

  /** Self-paid claim: the same on-chain faucet instruction, signed by the user's wallet. */
  const claimWithWallet = () =>
    tx.send((signer) => claimFaucet(signer, signer.address), {
      pending: fc.claiming,
      success: fc.claimed,
    });

  const canSelfClaim = (balances.data?.sol ?? 0n) >= MIN_SOL_TO_SELF_CLAIM;

  return (
    <div className="relative isolate mx-auto max-w-2xl py-4 lg:py-10">
      {/* The light of the page: a live aurora behind the claim and the balances, fading into
          the stage below (CSS light without WebGPU or with reduced motion). */}
      <ShaderBackdrop
        scene="aurora"
        className="-z-10 -mx-4 -mt-5 h-[460px] [mask-image:radial-gradient(ellipse_50%_100%_at_50%_0%,black_40%,transparent_100%)] sm:-mx-24 sm:h-[540px] lg:-mt-10"
      />
      {/* A two-weight headline: the claim in the title weight, its second half light. */}
      <h1 className="display text-[44px] wrap-anywhere sm:text-[64px]">
        {fc.headline}
        <br />
        <span className="font-light text-muted">{fc.headlineAccent}</span>
      </h1>
      <p className="mt-5 max-w-lg text-[17px] leading-relaxed text-muted">{fc.intro}</p>

      <div className="mt-8 overflow-hidden rounded-2xl border border-line bg-section [--cell-bg:var(--color-section)]">
        {address ? (
          <>
            <dl className="cells grid-cols-2">
              {[
                { label: t.common.usdc(IS_TEST_NETWORK), value: balances.data ? formatUsd(balances.data.usdc) : "—" },
                { label: t.common.solForFees, value: balances.data ? formatSol(balances.data.sol) : "—" },
              ].map((balance) => (
                <div key={balance.label} className="p-5">
                  {/* A size container: a long balance gets smaller instead of leaving its cell. */}
                  <div className="[container-type:inline-size]">
                    <dt className="eyebrow text-faint">{balance.label}</dt>
                    <dd className="stat mt-2 text-4xl sm:text-5xl" style={figureSize(balance.value, 48, 96, 20)}>
                      {balance.value}
                    </dd>
                  </div>
                </div>
              ))}
            </dl>
            <div className="flex flex-col gap-3 border-t border-line p-5 sm:flex-row sm:items-center">
              <Button size="lg" arrow loading={sponsoring} onClick={claimSponsored}>
                {fc.getFunds}
              </Button>
              {canSelfClaim ? (
                <Button variant="ghost" loading={tx.pending} onClick={claimWithWallet}>
                  {fc.claimWithWallet}
                </Button>
              ) : null}
            </div>
          </>
        ) : (
          <div className="flex flex-col items-start gap-4 p-5">
            <p className="text-[15px] text-muted">
              {ready ? fc.connectHint : fc.looking}
            </p>
            <Button size="lg" onClick={openWallet} disabled={!ready}>
              {t.common.connectWallet}
            </Button>
          </div>
        )}
      </div>

      <dl className="mt-10 grid grid-cols-1 gap-x-8 gap-y-6 border-t border-line pt-7 text-[15px] sm:grid-cols-3">
        <div>
          <dt className="font-medium">{fc.perClaim}</dt>
          <dd className="mt-1.5 leading-relaxed text-muted">{fc.perClaimBody}</dd>
        </div>
        <div>
          <dt className="font-medium">{fc.solTitle}</dt>
          <dd className="mt-1.5 leading-relaxed text-muted">{fc.solBody}</dd>
        </div>
        <div>
          <dt className="font-medium">{fc.token}</dt>
          <dd className="mt-1.5 leading-relaxed text-muted">
            {fc.tokenBody}
            <AddressPill value={USDC_MINT} className="mt-1 flex" />
          </dd>
        </div>
      </dl>
    </div>
  );
}
