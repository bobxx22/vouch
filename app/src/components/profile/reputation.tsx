"use client";

import { address as toAddress } from "@solana/kit";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { Explainer } from "@/components/ui/explainer";
import { ExplorerLink } from "@/components/ui/misc";
import { formatCount, formatUsd, handleOf } from "@/lib/client/format";
import { useT } from "@/lib/client/i18n";
import { MASK, useStreamer } from "@/lib/client/streamer";
import { reliabilityOf, trackRecordOf } from "@/lib/shared/reputation";
import type { ProfileDto } from "@/lib/shared/types";
import { profilePda } from "@/lib/solana/pdas";

/**
 * The figures of a profile, as large numbers with a caption each (numbers are the loudest
 * type of the interface): money received and followers, then the two reputation figures (see
 * `lib/shared/reputation.ts`). Each one opens an explanation of what it is, how it is counted
 * and where it is read from.
 */
export function ProfileMetrics({ profile }: { profile: ProfileDto }) {
  const t = useT();
  const r = t.reputation;
  const streamer = useStreamer();
  const handle = handleOf(profile);
  const reliability = reliabilityOf(profile);
  const record = trackRecordOf(profile);
  const account = useQuery({
    queryKey: ["profile-pda", profile.wallet],
    queryFn: () => profilePda(toAddress(profile.wallet)),
    staleTime: Infinity,
  });

  const received = formatUsd(profile.totalReceived, { compact: true });
  const followers = streamer ? MASK : formatCount(profile.followers);
  const reliabilityValue = reliability.percent === null ? r.isNew : `${reliability.percent}%`;
  const reliabilityCaption =
    reliability.judged === 0 ? r.noPromises : r.keptOf(reliability.kept, reliability.judged);

  const onChain = (
    <Source
      onChain
      text={profile.onChain ? r.onChain(handle) : r.noProfile(handle)}
      account={profile.onChain ? account.data : undefined}
    />
  );

  return (
    <div
      className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 min-[520px]:flex min-[520px]:flex-wrap min-[520px]:gap-x-9"
      role="group"
      aria-label={r.aria}
    >
      <Explainer
        label={r.explainAria(r.received.title)}
        title={r.received.title}
        trigger={<Metric value={received} label={r.receivedLabel} />}
      >
        <Explanation
          value={formatUsd(profile.totalReceived)}
          caption={r.receivedCaption(formatUsd(profile.totalTips))}
          what={r.received.what(handle)}
          how={r.received.how}
          source={onChain}
        />
      </Explainer>

      <Explainer
        label={r.explainAria(r.followers.title)}
        title={r.followers.title}
        trigger={<Metric value={followers} label={r.followersLabel(profile.followers)} />}
      >
        <Explanation
          value={followers}
          what={r.followers.what(handle)}
          how={r.followers.how}
          source={<Source text={r.offChain} />}
        />
      </Explainer>

      <Explainer
        label={r.explainAria(r.reliability.title)}
        title={r.reliability.title}
        trigger={<Metric value={reliabilityValue} label={r.reliability.title} caption={reliabilityCaption} />}
      >
        <Explanation
          value={reliabilityValue}
          caption={reliabilityCaption}
          what={r.reliability.what(handle)}
          how={r.reliability.how}
          source={onChain}
        />
      </Explainer>

      <Explainer
        label={r.explainAria(r.trackRecord.title)}
        title={r.trackRecord.title}
        trigger={
          <Metric value={formatCount(record.total)} label={r.trackRecord.title} caption={r.completed(record.total)} />
        }
      >
        <Explanation
          value={formatCount(record.total)}
          caption={r.breakdown(record.asks, record.promises, record.auctions)}
          what={r.trackRecord.what(handle)}
          how={r.trackRecord.how}
          source={onChain}
        />
      </Explainer>
    </div>
  );
}

/** One figure: the number, what it is, and a line of detail under it when there is one. */
function Metric({ value, label, caption }: { value: ReactNode; label: string; caption?: string }) {
  return (
    <span className="flex min-w-0 flex-col items-start py-0.5">
      <span className="stat text-[26px] whitespace-nowrap text-ink sm:text-[30px]">{value}</span>
      <span className="mt-1.5 text-[13px] leading-snug font-medium text-muted">{label}</span>
      {caption ? <span className="text-[12px] leading-snug text-faint">{caption}</span> : null}
    </span>
  );
}

function Explanation({
  value,
  caption,
  what,
  how,
  source,
}: {
  value: string;
  caption?: string;
  what: string;
  how: string;
  source: ReactNode;
}) {
  const t = useT();
  return (
    <div>
      <p className="stat text-[34px] wrap-anywhere">{value}</p>
      {caption ? <p className="mt-1.5 text-[13px] leading-snug text-muted">{caption}</p> : null}
      <dl className="mt-4 flex flex-col gap-3 border-t border-line pt-4 text-[14px] leading-relaxed">
        <div>
          <dt className="eyebrow text-faint">{t.reputation.whatItIs}</dt>
          <dd className="mt-1 text-ink/85">{what}</dd>
        </div>
        <div>
          <dt className="eyebrow text-faint">{t.reputation.howCounted}</dt>
          <dd className="mt-1 text-ink/85">{how}</dd>
        </div>
      </dl>
      <div className="mt-4 border-t border-line pt-4">{source}</div>
    </div>
  );
}

/** Where a figure comes from: the chain (with the account on Explorer) or the app's database. */
function Source({ onChain = false, text, account }: { onChain?: boolean; text: string; account?: string }) {
  const t = useT();
  return (
    <div>
      <p className="flex gap-2.5 text-[13px] leading-snug text-muted">
        <span
          className={`mt-[6px] size-1.5 shrink-0 rounded-full ${onChain ? "bg-green" : "bg-faint"}`}
          aria-hidden
        />
        <span>{text}</span>
      </p>
      {account ? (
        <ExplorerLink value={account} className="mt-2.5 ml-4">
          {t.reputation.viewAccount}
        </ExplorerLink>
      ) : null}
    </div>
  );
}
