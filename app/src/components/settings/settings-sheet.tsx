"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Download, LogOut, Trash2, Unplug, Wallet } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { toast } from "sonner";

import { useUi } from "@/app/providers";
import { Button } from "@/components/ui/button";
import { AddressPill, ExplorerLink, inputClass } from "@/components/ui/misc";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { api, downloadMyData } from "@/lib/client/api";
import { describeError } from "@/lib/client/errors";
import {
  useDisconnectWallet,
  useEnsureSession,
  useMyProfile,
  useResetOnOpen,
  useSession,
  useSignOut,
  useWallet,
} from "@/lib/client/hooks";
import { setLocale, useT } from "@/lib/client/i18n";
import { setPref, usePrefs } from "@/lib/client/prefs";
import { setStreamerMode } from "@/lib/client/streamer";
import { wheelSound } from "@/lib/client/sound";
import { type Locale, LOCALE_NAMES, LOCALES } from "@/lib/i18n";
import { confirmsDeletion, deletionPhrase } from "@/lib/shared/user-data";

/** Languages are listed under their own names, whatever language is on screen. */
const LANGUAGE_OPTIONS = LOCALES.map((value) => ({ value, label: LOCALE_NAMES[value] }));

/**
 * Settings: how the app looks and sounds in this browser, the wallet and its session, and
 * the person's own data. Opens from the left rail, the wallet panel and the profile page.
 */
export function SettingsSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const prefs = usePrefs();
  const t = useT();
  const s = t.settings;

  const changeLanguage = (locale: Locale) => {
    setLocale(locale).catch((error: unknown) => {
      toast.error(s.languageFailed, { description: describeError(error) });
    });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={s.title} description={s.description}>
      <Section title={s.appearance}>
        <Row label={s.language} hint={s.languageHint}>
          <Segmented
            label={s.language}
            value={prefs.locale}
            options={LANGUAGE_OPTIONS}
            onChange={changeLanguage}
          />
        </Row>
        <Row label={s.theme} hint={s.themeHint}>
          <Segmented
            label={s.theme}
            value={prefs.theme}
            options={[
              { value: "dark", label: s.dark },
              { value: "dimmed", label: s.dimmed },
            ]}
            onChange={(value) => setPref("theme", value)}
          />
        </Row>
        <Row label={s.motion} hint={s.motionHint}>
          <Segmented
            label={s.motion}
            value={prefs.motion}
            options={[
              { value: "system", label: s.system },
              { value: "reduce", label: s.on },
              { value: "full", label: s.off },
            ]}
            onChange={(value) => setPref("motion", value)}
          />
        </Row>
        <Row label={s.feed} hint={s.feedHint}>
          <Segmented
            label={s.feed}
            value={prefs.feedView}
            options={[
              { value: "list", label: s.list },
              { value: "swipe", label: s.swipe },
              { value: "grid", label: s.grid },
            ]}
            onChange={(value) => setPref("feedView", value)}
          />
        </Row>
      </Section>

      <Section title={t.streamer.section}>
        <Row label={t.streamer.setting} hint={t.streamer.settingHint}>
          <Segmented
            label={t.streamer.setting}
            value={prefs.streamer}
            options={[
              { value: "off", label: s.off },
              { value: "on", label: s.on },
            ]}
            onChange={(value) => void setStreamerMode(value === "on")}
          />
        </Row>
      </Section>

      <Section title={s.sound}>
        <Row label={s.wheelSound} hint={s.wheelSoundHint}>
          <Segmented
            label={s.wheelSound}
            value={prefs.sound}
            options={[
              { value: "on", label: s.on },
              { value: "off", label: s.off },
            ]}
            onChange={(value) => {
              setPref("sound", value);
              // Switching it on is a click, which is what lets the browser start audio.
              if (value === "on") wheelSound.unlock();
            }}
          />
        </Row>
      </Section>

      <Section title={s.wallet}>
        <WalletSettings onClose={() => onOpenChange(false)} />
      </Section>

      <Section title={s.data}>
        <DataSettings open={open} onClose={() => onOpenChange(false)} />
      </Section>
    </Sheet>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-9 first:mt-0">
      {/* Section titles are labels, not headings: the rows below carry the weight. */}
      <h3 className="eyebrow border-b border-line pb-2.5 text-faint wrap-anywhere">{title}</h3>
      <div>{children}</div>
    </section>
  );
}

/** One setting: what it is, what it changes, and its control. Stacks on phones. */
function Row({ label, hint, children }: { label: string; hint: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-b border-line py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0">
        <p className="text-[15px] font-medium">{label}</p>
        <p className="mt-0.5 text-[13px] leading-snug text-muted">{hint}</p>
      </div>
      <div className="shrink-0 sm:w-60">{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Wallet and session
// ---------------------------------------------------------------------------

function WalletSettings({ onClose }: { onClose: () => void }) {
  const { address, walletName } = useWallet();
  const { openWallet } = useUi();
  const session = useSession();
  const ensureSession = useEnsureSession();
  const signOut = useSignOut();
  const disconnect = useDisconnectWallet();
  const t = useT();
  const s = t.settings;
  const [busy, setBusy] = useState<"session" | "wallet" | null>(null);

  if (!address) {
    return (
      <div className="border-b border-line py-4">
        <p className="text-[15px] leading-relaxed text-muted">{s.noWallet}</p>
        <Button
          className="mt-3"
          size="sm"
          variant="secondary"
          icon={<Wallet className="size-4" aria-hidden />}
          onClick={() => {
            onClose();
            openWallet();
          }}
        >
          {t.common.connectWallet}
        </Button>
      </div>
    );
  }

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
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line py-4">
        <div className="min-w-0">
          <p className="text-[13px] text-muted">{s.connectedWith(walletName)}</p>
          <AddressPill value={address} className="text-[15px] text-ink" />
        </div>
        <ExplorerLink value={address}>{s.viewOnExplorer}</ExplorerLink>
      </div>

      <Row label={s.session} hint={signedIn ? s.signedIn : s.signedOut}>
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
      </Row>

      <Row label={s.walletRow} hint={s.walletHint}>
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
      </Row>
    </>
  );
}

// ---------------------------------------------------------------------------
// Privacy and data
// ---------------------------------------------------------------------------

function DataSettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { address } = useWallet();
  const { openWallet } = useUi();
  const profile = useMyProfile();
  const ensureSession = useEnsureSession();
  const queryClient = useQueryClient();
  const inputId = useId();
  const t = useT();
  const s = t.settings;

  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState<"download" | "delete" | null>(null);
  useResetOnOpen(open, () => {
    setConfirming(false);
    setTyped("");
  });

  const username = profile.data?.username ?? null;
  const phrase = deletionPhrase(username);
  // Until the profile has loaded it is unknown which phrase the server will ask for.
  const phraseKnown = !profile.isLoading;

  const download = async () => {
    setBusy("download");
    try {
      if (!(await ensureSession())) return;
      await downloadMyData();
      toast.success(s.downloading, { description: s.downloadingBody });
    } catch (error) {
      toast.error(s.downloadFailed, { description: describeError(error) });
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy("delete");
    try {
      if (!(await ensureSession())) return;
      const { deleted } = await api.deleteMyData(typed);
      setConfirming(false);
      setTyped("");
      // Every list on screen may have shown something that no longer exists.
      await queryClient.invalidateQueries();
      toast.success(s.deleted, { description: s.removed(deleted) });
    } catch (error) {
      toast.error(s.deleteFailed, { description: describeError(error) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="py-4">
      <p className="text-[15px] leading-relaxed text-muted">{s.dataIntro}</p>

      <dl className="cells mt-4 border-y border-line [--cell-bg:var(--color-elev)] sm:grid-cols-2">
        <div className="py-3.5 sm:pr-4">
          <dt className="text-[15px] font-medium">{s.onChainTitle}</dt>
          <dd className="mt-1 text-[13px] leading-relaxed text-muted">{s.onChainBody}</dd>
        </div>
        <div className="py-3.5 sm:pl-4">
          <dt className="text-[15px] font-medium">{s.offChainTitle}</dt>
          <dd className="mt-1 text-[13px] leading-relaxed text-muted">{s.offChainBody}</dd>
        </div>
      </dl>

      {!address ? (
        <div className="mt-4">
          <p className="text-[13px] leading-relaxed text-muted">{s.connectForData}</p>
          <Button
            className="mt-3"
            size="sm"
            icon={<Wallet className="size-4" aria-hidden />}
            onClick={() => {
              onClose();
              openWallet();
            }}
          >
            {t.common.connectWallet}
          </Button>
        </div>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              loading={busy === "download"}
              disabled={busy !== null}
              icon={<Download className="size-4" aria-hidden />}
              onClick={() => void download()}
            >
              {s.download}
            </Button>
            {confirming ? null : (
              <Button
                variant="secondary"
                size="sm"
                disabled={busy !== null}
                icon={<Trash2 className="size-4" aria-hidden />}
                onClick={() => setConfirming(true)}
              >
                {s.delete}
              </Button>
            )}
          </div>
          <p className="mt-2 text-[13px] leading-snug text-muted">{s.dataNote}</p>

          {confirming ? (
            <form
              className="mt-4 rounded-xl border border-danger/50 p-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (phraseKnown && confirmsDeletion(typed, username) && busy === null) void remove();
              }}
            >
              <h4 className="text-[15px] font-medium">{s.confirmTitle}</h4>
              <p className="mt-2 text-[13px] leading-relaxed text-muted">
                <span className="font-medium text-ink">{s.deletedForGood}</span> {s.deletedList}
              </p>
              <p className="mt-2 text-[13px] leading-relaxed text-muted">
                <span className="font-medium text-ink">{s.stays}</span> {s.staysList}
              </p>
              <label htmlFor={inputId} className="mt-4 mb-2 block text-[13px] font-medium">
                {s.typeToConfirm(<span className="font-mono">{phrase}</span>)}
              </label>
              <input
                id={inputId}
                className={inputClass}
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                placeholder={phrase}
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
              />
              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  type="submit"
                  variant="danger"
                  size="sm"
                  loading={busy === "delete"}
                  disabled={!phraseKnown || !confirmsDeletion(typed, username) || busy !== null}
                  icon={<Trash2 className="size-4" aria-hidden />}
                >
                  {s.deleteForGood}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy === "delete"}
                  onClick={() => {
                    setConfirming(false);
                    setTyped("");
                  }}
                >
                  {t.common.cancel}
                </Button>
              </div>
            </form>
          ) : null}
        </>
      )}
    </div>
  );
}
