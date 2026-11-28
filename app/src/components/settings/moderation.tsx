"use client";

import { useQuery } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { AppLink as Link, SafeText } from "@/components/ui/sensitive";
import { api, ApiClientError } from "@/lib/client/api";
import { handleOf, timeAgo } from "@/lib/client/format";
import { useEnsureSession, useSession, useWallet } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";

/** The moderator's list of reports. The server answers only to the moderator wallet. */
export function ModerationView() {
  const t = useT();
  const m = t.moderation;
  const { address, ready } = useWallet();
  const session = useSession();
  const ensureSession = useEnsureSession();
  const signedIn = Boolean(address) && session.wallet === address;
  const reports = useQuery({
    queryKey: ["reports", address],
    queryFn: async () => (await api.reports()).reports,
    enabled: signedIn,
    retry: false,
  });

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="display text-[34px] sm:text-[40px]">{m.title}</h1>
      <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-muted">{m.description}</p>
      <div className="mt-8">
        {!ready || session.isLoading || (signedIn && reports.isLoading) ? (
          <Skeleton className="h-48 w-full" />
        ) : !signedIn ? (
          <EmptyState
            title={m.title}
            action={<Button onClick={() => void ensureSession()}>{t.common.signIn}</Button>}
          >
            {m.notModerator}
          </EmptyState>
        ) : reports.error ? (
          <EmptyState title={m.title}>
            {reports.error instanceof ApiClientError && reports.error.status === 403
              ? m.notModerator
              : t.common.networkDown}
          </EmptyState>
        ) : (reports.data ?? []).length === 0 ? (
          <EmptyState title={m.none} />
        ) : (
          <ul className="border-t border-line">
            {reports.data!.map((report) => (
              <li key={report.id} className="border-b border-line py-4">
                <p className="eyebrow text-danger">{t.postMenu.reasons[report.reason]}</p>
                <Link href={`/p/${report.post}`} className="mt-1 block text-[16px] font-medium hover:underline">
                  {report.postTitle ? <SafeText text={report.postTitle} /> : report.post}
                </Link>
                {report.note ? (
                  <p className="mt-1 text-[14px] leading-relaxed text-ink/85 wrap-anywhere">
                    <SafeText text={report.note} />
                  </p>
                ) : null}
                <p className="mt-1.5 text-[12px] text-muted">
                  {m.against(handleOf(report.creator))} · {m.by(handleOf(report.reporter))} ·{" "}
                  {timeAgo(report.createdAt)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
