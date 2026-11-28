"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useBlock } from "@/components/profile/block-sheet";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { Segmented } from "@/components/ui/segmented";
import { AppLink as Link } from "@/components/ui/sensitive";
import { api } from "@/lib/client/api";
import { handleOf, nameOf, timeAgo } from "@/lib/client/format";
import { useEnsureSession, useSession, useWallet } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import { usePrefs } from "@/lib/client/prefs";
import { setStreamerMode } from "@/lib/client/streamer";

import { SettingsGroup, SettingsHeader, SettingsRow } from "./rows";

/** Privacy and safety: what the screen shows while streaming, and the accounts kept away. */
export function PrivacySettings() {
  const prefs = usePrefs();
  const t = useT();
  const s = t.settings;
  const section = t.settingsNav.sections.privacy;

  return (
    <div>
      <SettingsHeader title={section.title} description={section.description} />

      <SettingsGroup title={t.streamer.section}>
        <SettingsRow id="streamer" label={t.streamer.setting} hint={t.streamer.settingHint}>
          <Segmented
            label={t.streamer.setting}
            value={prefs.streamer}
            options={[
              { value: "off", label: s.off },
              { value: "on", label: s.on },
            ]}
            onChange={(value) => void setStreamerMode(value === "on")}
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title={t.blocking.listTitle} id="blocked">
        <BlockedAccounts />
      </SettingsGroup>
    </div>
  );
}

function BlockedAccounts() {
  const t = useT();
  const { address, ready } = useWallet();
  const session = useSession();
  const ensureSession = useEnsureSession();
  const signedIn = Boolean(address) && session.wallet === address;
  const blocks = useQuery({
    queryKey: ["blocks", address],
    queryFn: async () => (await api.myBlocks()).blocked,
    enabled: signedIn,
    staleTime: 10_000,
  });
  const unblock = useBlock();
  const [busy, setBusy] = useState<string | null>(null);

  if (!ready || session.isLoading || (signedIn && blocks.isLoading)) {
    return <Skeleton className="mt-4 h-24 w-full" />;
  }
  if (!signedIn) {
    return (
      <div className="py-4">
        <p className="text-[14px] text-muted">{t.blocking.signIn}</p>
        <Button className="mt-3" size="sm" variant="secondary" onClick={() => void ensureSession()}>
          {t.common.signIn}
        </Button>
      </div>
    );
  }
  const people = blocks.data ?? [];
  if (people.length === 0) {
    return <p className="py-4 text-[14px] leading-relaxed text-muted">{t.blocking.listEmpty}</p>;
  }
  return (
    <ul>
      {people.map((person) => (
        <li key={person.wallet} className="flex items-center gap-4 border-b border-line py-3.5">
          <Link
            href={`/u/${person.username ?? person.wallet}`}
            className="flex min-w-0 flex-1 items-center gap-3 rounded-lg"
          >
            <Avatar author={person} size={36} />
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-medium">{nameOf(person)}</span>
              <span className="block truncate text-[13px] text-muted">
                {handleOf(person)} · {t.blocking.since(timeAgo(person.since))}
              </span>
            </span>
          </Link>
          <Button
            variant="secondary"
            size="sm"
            loading={busy === person.wallet}
            disabled={busy !== null}
            aria-label={t.blocking.unblock(handleOf(person))}
            onClick={() => {
              setBusy(person.wallet);
              void unblock(person, false).finally(() => setBusy(null));
            }}
          >
            {t.blocking.unblockShort}
          </Button>
        </li>
      ))}
    </ul>
  );
}
