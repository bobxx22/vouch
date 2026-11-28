"use client";

import { LogOut, Unplug, Wallet } from "lucide-react";
import { useEffect, useState } from "react";

import { useUi } from "@/app/providers";
import { ClaimUsername } from "@/components/profile/claim-username";
import { useProfileEditor } from "@/components/profile/edit-profile-sheet";
import { Button, buttonClasses } from "@/components/ui/button";
import { AddressPill, ExplorerLink, Skeleton } from "@/components/ui/misc";
import { HiddenWhileStreaming, AppLink as Link } from "@/components/ui/sensitive";
import {
  useDisconnectWallet,
  useEnsureSession,
  useMe,
  useMyProfile,
  useSession,
  useSignOut,
  useWallet,
} from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import { useStreamer } from "@/lib/client/streamer";
import type { ProfileDto } from "@/lib/shared/types";

import { SettingsGroup, SettingsHeader, SettingsRow } from "./rows";

/** Account: the profile as others see it, and the wallet and session of this browser. */
export function AccountSettings() {
  const t = useT();
  const { address, ready } = useWallet();
  const section = t.settingsNav.sections.account;
  return (
    <div>
      <SettingsHeader title={section.title} description={section.description} />
      {!ready ? (
        <Skeleton className="h-64 w-full" />
      ) : address ? (
        <>
          <ProfileSettings />
          <WalletSettings />
          <ModerationLink />
        </>
      ) : (
        <ConnectFirst />
      )}
    </div>
  );
}

/** Everything in this section belongs to a wallet: without one, the way to connect it. */
function ConnectFirst() {
  const { openWallet } = useUi();
  const t = useT();
  return (
    <div className="border-y border-line py-5">
      <p className="max-w-lg text-[15px] leading-relaxed text-muted">{t.settings.noWallet}</p>
      <Button
        className="mt-4"
        size="sm"
        icon={<Wallet className="size-4" aria-hidden />}
        onClick={openWallet}
      >
        {t.common.connectWallet}
      </Button>
    </div>
  );
}

function ProfileSettings() {
  const t = useT();
  const profile = useMyProfile();
  const streamer = useStreamer();

  let body;
  if (profile.isLoading) {
    body = <Skeleton className="mt-4 h-48 w-full" />;
  } else if (streamer) {
    body = (
      <div className="py-4">
        <HiddenWhileStreaming>{t.streamer.editHidden}</HiddenWhileStreaming>
      </div>
    );
  } else if (!profile.data?.onChain) {
    body = (
      <div className="py-4">
        <p className="mb-4 text-[14px] leading-relaxed text-muted">{t.settingsNav.claimHint}</p>
        <ClaimUsername />
      </div>
    );
  } else {
    body = <ProfileForm profile={profile.data} />;
  }

  return (
    <SettingsGroup title={t.settingsNav.profile} id="profile">
      {body}
    </SettingsGroup>
  );
}

function ProfileForm({ profile }: { profile: ProfileDto }) {
  const t = useT();
  const editor = useProfileEditor(profile);
  const { reset } = editor;
  // A profile that arrives or changes elsewhere (another tab, the profile page's sheet) is
  // shown as saved; typing in progress is only replaced when the wallet itself changes.
  useEffect(() => reset(), [profile.wallet, reset]);

  return (
    <div className="py-5">
      <p className="mb-5 text-[13px] leading-snug text-muted">{t.settingsNav.profileHint}</p>
      {editor.fields}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button loading={editor.saving} disabled={editor.uploading} onClick={() => void editor.save()}>
          {t.editProfile.save}
        </Button>
        {profile.username ? (
          <Link
            href={`/u/${profile.username}`}
            className="text-[14px] font-medium text-muted underline decoration-white/25 underline-offset-4 hover:text-ink"
          >
            @{profile.username}
          </Link>
        ) : null}
      </div>
    </div>
  );
}

/** Shown to the moderator wallet only: the way to the reports. */
function ModerationLink() {
  const t = useT();
  const me = useMe();
  if (!me.data?.moderator) return null;
  return (
    <SettingsGroup title={t.moderation.title} id="moderation">
      <SettingsRow label={t.moderation.link} hint={t.moderation.linkHint}>
        <Link href="/moderation" className={buttonClasses({ variant: "secondary", size: "sm", full: true })}>
          {t.moderation.title}
        </Link>
      </SettingsRow>
    </SettingsGroup>
  );
}

function WalletSettings() {
  const { address, walletName } = useWallet();
  const session = useSession();
  const ensureSession = useEnsureSession();
  const signOut = useSignOut();
  const disconnect = useDisconnectWallet();
  const t = useT();
  const s = t.settings;
  const [busy, setBusy] = useState<"session" | "wallet" | null>(null);

  if (!address) return null;

  const signedIn = session.wallet === address;
  const run = async (what: "session" | "wallet", action: () => Promise<unknown>) => {
    setBusy(what);
    try {
      await action();
    } finally {
      setBusy(null);
    }
  };

  return (
    <SettingsGroup title={t.settingsNav.wallet} id="wallet">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line py-4">
        <div className="min-w-0">
          <p className="text-[13px] text-muted">{s.connectedWith(walletName)}</p>
          <AddressPill value={address} className="text-[15px] text-ink" />
        </div>
        <ExplorerLink value={address}>{s.viewOnExplorer}</ExplorerLink>
      </div>

      <SettingsRow id="session" label={s.session} hint={signedIn ? s.signedIn : s.signedOut}>
        {signedIn ? (
          <Button
            variant="secondary"
            size="sm"
            full
            loading={busy === "session"}
            icon={<LogOut className="size-4" aria-hidden />}
            onClick={() => void run("session", signOut)}
          >
            {s.signOut}
          </Button>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            full
            loading={busy === "session"}
            onClick={() => void run("session", ensureSession)}
          >
            {t.common.signIn}
          </Button>
        )}
      </SettingsRow>

      <SettingsRow id="disconnect" label={s.walletRow} hint={s.walletHint}>
        <Button
          variant="secondary"
          size="sm"
          full
          loading={busy === "wallet"}
          icon={<Unplug className="size-4" aria-hidden />}
          onClick={() => void run("wallet", disconnect)}
        >
          {t.wallet.disconnect}
        </Button>
      </SettingsRow>
    </SettingsGroup>
  );
}
