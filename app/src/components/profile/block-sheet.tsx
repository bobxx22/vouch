"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Ban } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { api } from "@/lib/client/api";
import { describeError } from "@/lib/client/errors";
import { handleOf } from "@/lib/client/format";
import { useEnsureSession, useResetOnOpen } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import type { AuthorDto } from "@/lib/shared/types";

/** Everything a block hides; refreshed after blocking or unblocking. */
const AFFECTED = ["profile", "feed", "comments", "story-tray", "stories", "me", "blocks", "notifications"];

/** Blocks or unblocks one person, and calls back with the new state. */
export function useBlock() {
  const ensureSession = useEnsureSession();
  const queryClient = useQueryClient();
  const t = useT();
  return async (person: AuthorDto, block: boolean): Promise<boolean> => {
    try {
      if (!(await ensureSession())) return false;
      await api.block(person.wallet, block);
      await Promise.all(
        AFFECTED.map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      );
      toast.success(
        block ? t.blocking.blocked(handleOf(person)) : t.blocking.unblocked(handleOf(person)),
      );
      return true;
    } catch (error) {
      toast.error(t.blocking.failed, { description: describeError(error) });
      return false;
    }
  };
}

/**
 * The "more" sheet of someone else's profile: what blocking does, and the switch. Blocking asks
 * once more before it happens; unblocking does not.
 */
export function BlockSheet({
  person,
  blocked,
  open,
  onOpenChange,
}: {
  person: AuthorDto;
  blocked: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useT();
  const b = t.blocking;
  const block = useBlock();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  useResetOnOpen(open, () => setConfirming(false));
  const handle = handleOf(person);

  const run = async (next: boolean) => {
    setBusy(true);
    const done = await block(person, next);
    setBusy(false);
    if (done) onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={handle}>
      {blocked ? (
        <>
          <p className="text-[15px] leading-relaxed text-muted">{b.notice(handle)}</p>
          <Button className="mt-5" variant="secondary" loading={busy} onClick={() => void run(false)}>
            {b.unblock(handle)}
          </Button>
        </>
      ) : confirming ? (
        <>
          <h3 className="text-[17px] font-medium">{b.confirmTitle(handle)}</h3>
          <p className="mt-2 text-[15px] leading-relaxed text-muted">{b.confirmBody}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button
              variant="danger"
              loading={busy}
              icon={<Ban className="size-4" aria-hidden />}
              onClick={() => void run(true)}
            >
              {b.confirm}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>
              {t.common.cancel}
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-[15px] leading-relaxed text-muted">{b.blockHint}</p>
          <Button
            className="mt-5"
            variant="danger-quiet"
            icon={<Ban className="size-4" aria-hidden />}
            onClick={() => setConfirming(true)}
          >
            {b.block(handle)}
          </Button>
        </>
      )}
    </Sheet>
  );
}
