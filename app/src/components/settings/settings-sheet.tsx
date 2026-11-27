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
import { setPref, usePrefs } from "@/lib/client/prefs";
import { wheelSound } from "@/lib/client/sound";
import { confirmsDeletion, type DeletionSummary, deletionPhrase } from "@/lib/shared/user-data";

const MOTION_OPTIONS = [
  { value: "system", label: "System" },
  { value: "reduce", label: "On" },
  { value: "full", label: "Off" },
] as const;

const FEED_OPTIONS = [
  { value: "swipe", label: "Swipe" },
  { value: "grid", label: "Grid" },
] as const;

const SOUND_OPTIONS = [
  { value: "on", label: "On" },
  { value: "off", label: "Off" },
] as const;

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
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Settings"
      description="Appearance and sound are saved in this browser. Your wallet and your data are below."
    >
      <Section title="Appearance">
        <Row
          label="Reduce motion"
          hint="Cards, sheets and the wheel change state at once instead of moving. System follows your device."
        >
          <Segmented
            label="Reduce motion"
            value={prefs.motion}
            options={MOTION_OPTIONS}
            onChange={(value) => setPref("motion", value)}
          />
        </Row>
        <Row label="Feed layout" hint="Swipe shows one post at a time. Grid shows many at a glance.">
          <Segmented
            label="Feed layout"
            value={prefs.feed}
            options={FEED_OPTIONS}
            onChange={(value) => setPref("feed", value)}
          />
        </Row>
      </Section>

      <Section title="Sound">
        <Row label="Wheel sound" hint="Ticks while the auction wheel spins, and a chord for the winner.">
          <Segmented
            label="Wheel sound"
            value={prefs.sound}
            options={SOUND_OPTIONS}
            onChange={(value) => {
              setPref("sound", value);
              // Switching it on is a click, which is what lets the browser start audio.
              if (value === "on") wheelSound.unlock();
            }}
          />
        </Row>
      </Section>

      <Section title="Wallet and session">
        <WalletSettings onClose={() => onOpenChange(false)} />
      </Section>

      <Section title="Privacy and data">
        <DataSettings open={open} onClose={() => onOpenChange(false)} />
      </Section>
    </Sheet>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8 first:mt-0">
      <h3 className="display text-xl">{title}</h3>
      <div className="mt-1">{children}</div>
    </section>
  );
}

/** One setting: what it is, what it changes, and its control. Stacks on phones. */
function Row({ label, hint, children }: { label: string; hint: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-b border-line py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0">
        <p className="text-[15px] font-semibold">{label}</p>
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
  const [busy, setBusy] = useState<"session" | "wallet" | null>(null);

  if (!address) {
    return (
      <div className="border-b border-line py-4">
        <p className="text-[15px] leading-relaxed text-muted">
          No wallet is connected. Browsing works without one; paying, posting and signing in
          need a wallet.
        </p>
        <Button
          className="mt-3"
          size="sm"
          icon={<Wallet className="size-4" aria-hidden />}
          onClick={() => {
            onClose();
            openWallet();
          }}
        >
          Connect wallet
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
          <p className="text-[13px] text-muted">
            Connected with {walletName ?? "a wallet"} on devnet
          </p>
          <AddressPill value={address} className="text-[15px] text-ink" />
        </div>
        <ExplorerLink value={address}>View on Solana Explorer</ExplorerLink>
      </div>

      <Row
        label="Session"
        hint={
          signedIn
            ? "Signed in on this device. The session ends by itself after 7 days, or now if you sign out. Your wallet stays connected."
            : "Not signed in. Signing in is free and sends no transaction; it lets you comment, follow and open stories."
        }
      >
        {signedIn ? (
          <Button
            variant="secondary"
            size="sm"
            full
            loading={busy === "session"}
            icon={<LogOut className="size-4" aria-hidden />}
            onClick={() => void run("session", signOut)}
          >
            Sign out
          </Button>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            full
            loading={busy === "session"}
            onClick={() => void run("session", ensureSession)}
          >
            Sign in
          </Button>
        )}
      </Row>

      <Row label="Wallet" hint="Disconnecting also ends the session. Nothing on-chain changes.">
        <Button
          variant="secondary"
          size="sm"
          full
          loading={busy === "wallet"}
          icon={<Unplug className="size-4" aria-hidden />}
          onClick={() => void run("wallet", disconnect)}
        >
          Disconnect
        </Button>
      </Row>
    </>
  );
}

// ---------------------------------------------------------------------------
// Privacy and data
// ---------------------------------------------------------------------------

/** "profile details, 3 comments, 1 like" from the counts the server returned. */
function summarize(deleted: DeletionSummary): string {
  const plural = (count: number, one: string, many: string) =>
    count === 0 ? null : `${count} ${count === 1 ? one : many}`;
  const parts = [
    deleted.profile ? "profile details" : null,
    plural(deleted.comments, "comment", "comments"),
    plural(deleted.likes, "like", "likes"),
    plural(deleted.following, "follow", "follows"),
    plural(deleted.stories, "story", "stories"),
    plural(deleted.storyViews, "story view", "story views"),
    plural(deleted.files, "file", "files"),
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? `Removed: ${parts.join(", ")}.` : "There was nothing stored to remove.";
}

function DataSettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { address } = useWallet();
  const { openWallet } = useUi();
  const profile = useMyProfile();
  const ensureSession = useEnsureSession();
  const queryClient = useQueryClient();
  const inputId = useId();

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
      toast.success("Your data file is downloading", {
        description: "It is a JSON file. Links to private files inside it expire after an hour.",
      });
    } catch (error) {
      toast.error("The data file was not prepared", { description: describeError(error) });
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
      toast.success("Your off-chain data is deleted", { description: summarize(deleted) });
    } catch (error) {
      toast.error("Nothing was deleted", { description: describeError(error) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="py-4">
      <p className="text-[15px] leading-relaxed text-muted">Vouch holds two kinds of data about you.</p>

      <dl className="mt-4 grid gap-px bg-line sm:grid-cols-2">
        <div className="bg-elev py-3 sm:pr-4">
          <dt className="text-[15px] font-semibold">On-chain: permanent</dt>
          <dd className="mt-1 text-[13px] leading-relaxed text-muted">
            Your username, posts, contributions, tips and reputation are Solana accounts.
            Nobody can edit or delete them, including us. Escrow and reputation only work
            because that history cannot be rewritten.
          </dd>
        </div>
        <div className="bg-elev py-3 sm:pl-4">
          <dt className="text-[15px] font-semibold">Off-chain: yours to take or delete</dt>
          <dd className="mt-1 text-[13px] leading-relaxed text-muted">
            Display name, bio, avatar and links, comments, likes, who you follow, stories with
            their media, and which stories you watched.
          </dd>
        </div>
      </dl>

      {!address ? (
        <div className="mt-4">
          <p className="text-[13px] leading-relaxed text-muted">
            Connect the wallet whose data you want to download or delete.
          </p>
          <Button
            className="mt-3"
            size="sm"
            icon={<Wallet className="size-4" aria-hidden />}
            onClick={() => {
              onClose();
              openWallet();
            }}
          >
            Connect wallet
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
              Download my data
            </Button>
            {confirming ? null : (
              <Button
                variant="secondary"
                size="sm"
                disabled={busy !== null}
                icon={<Trash2 className="size-4" aria-hidden />}
                onClick={() => setConfirming(true)}
              >
                Delete my data
              </Button>
            )}
          </div>
          <p className="mt-2 text-[13px] leading-snug text-muted">
            The download is one JSON file with every row stored under your wallet. Both actions
            ask your wallet for a free signature if you are not signed in.
          </p>

          {confirming ? (
            <form
              className="mt-4 border border-danger/60 p-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (phraseKnown && confirmsDeletion(typed, username) && busy === null) void remove();
              }}
            >
              <h4 className="text-[15px] font-semibold">Delete your off-chain data?</h4>
              <p className="mt-2 text-[13px] leading-relaxed text-muted">
                <span className="font-semibold text-ink">Deleted for good:</span> your display
                name, bio, avatar and links, your comments and likes, the list of people you
                follow, your stories with their media, and your story views.
              </p>
              <p className="mt-2 text-[13px] leading-relaxed text-muted">
                <span className="font-semibold text-ink">Stays:</span> everything on-chain. The
                descriptions and pictures of your posts, your proofs and your dispute notes
                stay too: each is the readable half of a hash you put on-chain, and other
                people&apos;s money may depend on it. The faucet keeps its log of grants.
              </p>
              <label htmlFor={inputId} className="mt-4 mb-2 block text-[13px] font-semibold">
                Type <span className="font-mono">{phrase}</span> to confirm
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
                  Delete for good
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
                  Cancel
                </Button>
              </div>
            </form>
          ) : null}
        </>
      )}
    </div>
  );
}
