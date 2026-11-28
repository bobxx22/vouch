"use client";

import { clsx } from "clsx";
import { Bookmark, BookmarkCheck, EyeOff, Flag, Link2, MoreHorizontal, Send, UserX } from "lucide-react";
import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import { usePostActions } from "@/lib/client/curation";
import { handleOf } from "@/lib/client/format";
import { useMediaQuery, useResetOnOpen, useWallet } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import { useStreamer } from "@/lib/client/streamer";
import { REPORT_NOTE_MAX, REPORT_REASONS, type ReportReason } from "@/lib/shared/curation";
import type { PostDto } from "@/lib/shared/types";

/** Wide screens with a mouse get a dropdown; phones and tablets a bottom sheet. */
const DROPDOWN_QUERY = "(min-width: 768px) and (pointer: fine)";

type Item = { id: string; icon: ReactNode; label: string; danger?: boolean; run: () => void };

/**
 * The "…" of a post, in every view: save it, hide it, stop seeing its creator, copy its link,
 * share its Blink, report it. A dropdown on a computer, a bottom sheet on a phone.
 */
export function PostMenu({
  post,
  onShare,
  className,
}: {
  post: PostDto;
  onShare: (post: PostDto) => void;
  className?: string;
}) {
  const t = useT();
  const m = t.postMenu;
  const { address } = useWallet();
  const streamer = useStreamer();
  const actions = usePostActions();
  const dropdown = useMediaQuery(DROPDOWN_QUERY);
  const [open, setOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [alignStart, setAlignStart] = useState(false);
  const menuId = useId();
  const own = address === post.author.wallet;

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) button.current?.focus();
  };

  const items: Item[] = [
    {
      id: "save",
      icon: post.saved ? <BookmarkCheck className="size-[18px]" aria-hidden /> : <Bookmark className="size-[18px]" aria-hidden />,
      label: post.saved ? m.unsave : m.save,
      run: () => void actions.save(post, !post.saved),
    },
    ...(own
      ? []
      : [
          {
            id: "hide",
            icon: <EyeOff className="size-[18px]" aria-hidden />,
            label: m.hide,
            run: () => void actions.hide(post),
          },
          {
            id: "mute",
            icon: <UserX className="size-[18px]" aria-hidden />,
            label: m.mute(handleOf(post.author)),
            run: () => void actions.mute(post),
          },
        ]),
    // A link or a Blink would show viewers of a stream which post this is.
    ...(streamer
      ? []
      : [
          {
            id: "copy",
            icon: <Link2 className="size-[18px]" aria-hidden />,
            label: m.copyLink,
            run: () => {
              void navigator.clipboard
                .writeText(`${window.location.origin}/p/${post.address}`)
                .then(() => toast.success(m.linkCopied))
                .catch(() => toast.error(m.failed));
            },
          },
          {
            id: "share",
            icon: <Send className="size-[18px]" aria-hidden />,
            label: m.shareBlink,
            run: () => onShare(post),
          },
        ]),
    ...(own
      ? []
      : [
          {
            id: "report",
            icon: <Flag className="size-[18px]" aria-hidden />,
            label: m.report,
            danger: true,
            run: () => setReporting(true),
          },
        ]),
  ];

  const choose = (item: Item) => {
    close(false);
    item.run();
  };

  // A dropdown near the right edge opens towards the left (the usual case: the button is there).
  useLayoutEffect(() => {
    if (!open || !dropdown || !button.current) return;
    const rect = button.current.getBoundingClientRect();
    setAlignStart(rect.right - 256 < 16);
  }, [open, dropdown]);

  useEffect(() => {
    if (!open || !dropdown) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panel.current?.contains(target) || button.current?.contains(target)) return;
      close(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close(true);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, dropdown]);

  // The first item takes the focus when the dropdown opens from the keyboard.
  useEffect(() => {
    if (open && dropdown) panel.current?.querySelector<HTMLButtonElement>("[role=menuitem]")?.focus();
  }, [open, dropdown]);

  const list = (
    <ul className="flex flex-col" role={dropdown ? "menu" : undefined} aria-label={m.open}>
      {items.map((item) => (
        <li key={item.id} role="none">
          <button
            type="button"
            role={dropdown ? "menuitem" : undefined}
            onClick={() => choose(item)}
            className={clsx(
              "pressable flex w-full items-center gap-3 text-left font-medium focus-visible:-outline-offset-2",
              dropdown
                ? "h-10 rounded-lg px-3 text-[14px] hover:bg-white/6"
                : "border-b border-line py-4 text-[16px]",
              item.danger ? "text-danger" : "text-ink",
            )}
          >
            <span className={item.danger ? "text-danger" : "text-muted"}>{item.icon}</span>
            <span className="min-w-0 truncate">{item.label}</span>
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <span className={clsx("relative inline-flex", className)}>
      <button
        ref={button}
        type="button"
        aria-label={m.open}
        aria-haspopup={dropdown ? "menu" : "dialog"}
        aria-expanded={open}
        aria-controls={open && dropdown ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
        className="pressable flex size-9 items-center justify-center rounded-full text-muted hover:bg-white/6 hover:text-ink"
      >
        <MoreHorizontal className="size-5" aria-hidden />
      </button>
      {dropdown ? (
        open ? (
          <div
            ref={panel}
            id={menuId}
            className={clsx(
              "absolute top-full z-30 mt-1 w-64 rounded-xl border border-line-strong bg-elev p-1.5 shadow-[0_24px_60px_rgb(0_0_0/0.6)]",
              alignStart ? "left-0" : "right-0",
            )}
          >
            {list}
          </div>
        ) : null
      ) : (
        <Sheet open={open} onOpenChange={setOpen} title={m.title}>
          {list}
        </Sheet>
      )}
      {own ? null : (
        <ReportSheet
          post={post}
          open={reporting}
          onOpenChange={setReporting}
          send={(reason, note) => actions.report(post, reason, note)}
        />
      )}
    </span>
  );
}

function ReportSheet({
  post,
  open,
  onOpenChange,
  send,
}: {
  post: PostDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  send: (reason: ReportReason, note: string) => Promise<boolean>;
}) {
  const t = useT();
  const m = t.postMenu;
  const [reason, setReason] = useState<ReportReason>(REPORT_REASONS[0]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const noteId = useId();
  useResetOnOpen(open, () => {
    setReason(REPORT_REASONS[0]);
    setNote("");
  });

  const submit = async () => {
    setBusy(true);
    const done = await send(reason, note);
    setBusy(false);
    if (done) onOpenChange(false);
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={m.reportTitle}
      description={m.reportBody(handleOf(post.author))}
      footer={
        <Button full size="lg" variant="danger" loading={busy} onClick={() => void submit()}>
          {m.send}
        </Button>
      }
    >
      <fieldset>
        <legend className="sr-only">{m.reasonLabel}</legend>
        <div className="flex flex-col" role="radiogroup" aria-label={m.reasonLabel}>
          {REPORT_REASONS.map((value) => (
            <label
              key={value}
              className="flex cursor-pointer items-center gap-3 border-b border-line py-3.5 text-[15px] font-medium"
            >
              <input
                type="radio"
                name="report-reason"
                value={value}
                checked={reason === value}
                onChange={() => setReason(value)}
                className="size-4 accent-[#14f195]"
              />
              {m.reasons[value]}
            </label>
          ))}
        </div>
      </fieldset>
      <label htmlFor={noteId} className="mt-5 mb-2 block text-[13px] font-medium">
        {m.noteLabel}
      </label>
      <textarea
        id={noteId}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        maxLength={REPORT_NOTE_MAX}
        rows={3}
        className={inputClass}
      />
    </Sheet>
  );
}
