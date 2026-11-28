"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Download, Trash2, Wallet } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";

import { useUi } from "@/app/providers";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/misc";
import { api, downloadMyData } from "@/lib/client/api";
import { describeError } from "@/lib/client/errors";
import { useEnsureSession, useMe, useMyProfile, useWallet } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import { confirmsDeletion, deletionPhrase } from "@/lib/shared/user-data";

import { SettingsGroup, SettingsHeader } from "./rows";

/** Your data: what is kept where, the download, and the deletion of the off-chain part. */
export function DataSettings() {
  const t = useT();
  const s = t.settings;
  const section = t.settingsNav.sections.data;
  return (
    <div>
      <SettingsHeader title={section.title} description={section.description} />

      <SettingsGroup title={s.dataIntro}>
        <dl className="cells mt-4 border-y border-line sm:grid-cols-2">
          <div className="py-3.5 sm:pr-4">
            <dt className="text-[15px] font-medium">{s.onChainTitle}</dt>
            <dd className="mt-1 text-[13px] leading-relaxed text-muted">{s.onChainBody}</dd>
          </div>
          <div className="py-3.5 sm:pl-4">
            <dt className="text-[15px] font-medium">{s.offChainTitle}</dt>
            <dd className="mt-1 text-[13px] leading-relaxed text-muted">{s.offChainBody}</dd>
          </div>
        </dl>
      </SettingsGroup>

      <DataActions />
      <CloseAccount />
    </div>
  );
}

/**
 * Closing the account: the off-chain deletion plus a listing that hides the profile, confirmed
 * with the @username like the deletion. A closed account can be reopened here.
 */
function CloseAccount() {
  const { address } = useWallet();
  const profile = useMyProfile();
  const me = useMe();
  const ensureSession = useEnsureSession();
  const queryClient = useQueryClient();
  const inputId = useId();
  const t = useT();
  const c = t.closeAccount;
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);

  if (!address) return null;
  const username = profile.data?.username ?? null;
  const phrase = deletionPhrase(username);
  const phraseKnown = !profile.isLoading;
  const closed = me.data?.closed === true;

  const close = async () => {
    setBusy(true);
    try {
      if (!(await ensureSession())) return;
      const { deleted } = await api.closeAccount(typed);
      setConfirming(false);
      setTyped("");
      await queryClient.invalidateQueries();
      toast.success(c.closed, { description: t.settings.removed(deleted) });
    } catch (error) {
      toast.error(c.failed, { description: describeError(error) });
    } finally {
      setBusy(false);
    }
  };

  const reopen = async () => {
    setBusy(true);
    try {
      if (!(await ensureSession())) return;
      await api.reopenAccount();
      await queryClient.invalidateQueries();
      toast.success(c.reopened);
    } catch (error) {
      toast.error(c.reopenFailed, { description: describeError(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsGroup title={t.settingsNav.close} id="close">
      <div className="py-4">
        {closed ? (
          <>
            <p className="flex gap-2.5 text-[14px] leading-relaxed text-ink">
              <span className="mt-[9px] size-1.5 shrink-0 rounded-full bg-warn" aria-hidden />
              <span>{c.closedState}</span>
            </p>
            <p className="mt-2 text-[14px] leading-relaxed text-muted">{c.reopenNote}</p>
            <Button className="mt-4" size="sm" variant="secondary" loading={busy} onClick={() => void reopen()}>
              {c.reopen}
            </Button>
          </>
        ) : (
          <>
            <p className="text-[14px] leading-relaxed text-muted">{c.body}</p>
            <p className="mt-2 text-[14px] leading-relaxed text-muted">{c.stays}</p>
            {confirming ? (
              <form
                className="mt-5 rounded-xl border border-danger/50 p-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (phraseKnown && confirmsDeletion(typed, username) && !busy) void close();
                }}
              >
                <h3 className="text-[15px] font-medium">{c.confirmTitle}</h3>
                <label htmlFor={inputId} className="mt-3 mb-2 block text-[13px] font-medium">
                  {t.settings.typeToConfirm(<span className="font-mono">{phrase}</span>)}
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
                    loading={busy}
                    disabled={!phraseKnown || !confirmsDeletion(typed, username) || busy}
                  >
                    {c.confirm}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      setConfirming(false);
                      setTyped("");
                    }}
                  >
                    {t.common.cancel}
                  </Button>
                </div>
              </form>
            ) : (
              <Button
                className="mt-4"
                variant="danger-quiet"
                size="sm"
                onClick={() => setConfirming(true)}
              >
                {c.button}
              </Button>
            )}
          </>
        )}
      </div>
    </SettingsGroup>
  );
}

function DataActions() {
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

  if (!address) {
    return (
      <SettingsGroup title={t.settingsNav.download}>
        <div className="py-4">
          <p className="text-[14px] leading-relaxed text-muted">{s.connectForData}</p>
          <Button
            className="mt-3"
            size="sm"
            variant="secondary"
            icon={<Wallet className="size-4" aria-hidden />}
            onClick={openWallet}
          >
            {t.common.connectWallet}
          </Button>
        </div>
      </SettingsGroup>
    );
  }

  return (
    <>
      <SettingsGroup title={t.settingsNav.download} id="download">
        <div className="py-4">
          <p className="text-[14px] leading-relaxed text-muted">{s.dataNote}</p>
          <Button
            className="mt-4"
            variant="secondary"
            size="sm"
            loading={busy === "download"}
            disabled={busy !== null}
            icon={<Download className="size-4" aria-hidden />}
            onClick={() => void download()}
          >
            {s.download}
          </Button>
        </div>
      </SettingsGroup>

      <SettingsGroup title={t.settingsNav.delete} id="delete">
        <div className="py-4">
          <p className="text-[14px] leading-relaxed text-muted">
            <span className="font-medium text-ink">{s.deletedForGood}</span> {s.deletedList}
          </p>
          <p className="mt-2 text-[14px] leading-relaxed text-muted">
            <span className="font-medium text-ink">{s.stays}</span> {s.staysList}
          </p>

          {confirming ? (
            <form
              className="mt-5 rounded-xl border border-danger/50 p-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (phraseKnown && confirmsDeletion(typed, username) && busy === null) void remove();
              }}
            >
              <h3 className="text-[15px] font-medium">{s.confirmTitle}</h3>
              <label htmlFor={inputId} className="mt-3 mb-2 block text-[13px] font-medium">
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
          ) : (
            <Button
              className="mt-4"
              variant="danger-quiet"
              size="sm"
              disabled={busy !== null}
              icon={<Trash2 className="size-4" aria-hidden />}
              onClick={() => setConfirming(true)}
            >
              {s.delete}
            </Button>
          )}
        </div>
      </SettingsGroup>
    </>
  );
}
