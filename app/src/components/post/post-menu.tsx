"use client";

import { clsx } from "clsx";
import { Bookmark, BookmarkCheck, EyeOff, Flag, Link2, MoreHorizontal, Send, UserX } from "lucide-react";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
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

/** Room kept between the dropdown and the window's edges, and between it and its button. */
const EDGE = 8;
const GAP = 4;

const TRIGGER = {
  /** In a row of text: a quiet round button. */
  plain: "size-9 rounded-full text-muted hover:bg-white/6 hover:text-ink",
  /** On a picture, beside its tags: shaped like one, with a hit area larger than it looks. */
  tag: "on-media h-6 w-8 rounded-sm text-ink/85 after:absolute after:-inset-2 hover:text-white",
} as const;

type Item = { id: string; icon: ReactNode; label: string; danger?: boolean; run: () => void };

/**
 * The "…" of a post, in every view: save it, hide it, stop seeing its creator, copy its link,
 * share its Blink, report it. A dropdown on a computer, a bottom sheet on a phone.
 */
export function PostMenu({
  post,
  onShare,
  appearance = "plain",
  className,
}: {
  post: PostDto;
  onShare: (post: PostDto) => void;
  appearance?: keyof typeof TRIGGER;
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

  // Back on the button before the action runs: a sheet the action opens returns the focus there.
  // A bottom sheet hands the focus back by itself.
  const choose = (item: Item) => {
    close(dropdown);
    item.run();
  };

  /**
   * Puts the dropdown against its button: right edges together, or left edges when that would
   * leave the page's content (it would cover the navigation rail); below the button, or above it
   * when there is more room there; never past an edge of the window. False when the button is
   * out of sight.
   */
  const place = useCallback((): boolean => {
    const trigger = button.current;
    const menu = panel.current;
    if (!trigger || !menu) return false;
    const rect = trigger.getBoundingClientRect();
    const viewWidth = document.documentElement.clientWidth;
    const viewHeight = window.innerHeight;
    if (rect.bottom < 0 || rect.top > viewHeight) return false;
    const content = trigger.closest("main")?.getBoundingClientRect();
    const minLeft = Math.max(EDGE, (content?.left ?? 0) + EDGE);
    const maxRight = Math.min(viewWidth, content?.right ?? viewWidth) - EDGE;
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    let left = rect.right - width;
    if (left < minLeft) left = rect.left;
    left = Math.max(Math.min(left, maxRight - width), EDGE);
    const below = viewHeight - rect.bottom - GAP - EDGE;
    const above = rect.top - GAP - EDGE;
    const top = height <= below || below >= above ? rect.bottom + GAP : rect.top - GAP - height;
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(Math.min(Math.max(top, EDGE), viewHeight - height - EDGE))}px`;
    return true;
  }, []);

  // The dropdown is drawn at the end of the page, so that no card's edge can cut it, and follows
  // its button while the page scrolls; it closes when the button scrolls out of sight. Like any
  // menu, it opens with the focus on its first item.
  useLayoutEffect(() => {
    if (!open || !dropdown) return;
    place();
    panel.current?.querySelector<HTMLButtonElement>("[role=menuitem]")?.focus({ preventScroll: true });
    let frame = 0;
    const follow = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!place()) setOpen(false);
      });
    };
    window.addEventListener("scroll", follow, { capture: true, passive: true });
    window.addEventListener("resize", follow);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", follow, { capture: true });
      window.removeEventListener("resize", follow);
    };
  }, [open, dropdown, place]);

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

  // Arrows, Home and End move between the items. Tab leaves the menu as if from its button: the
  // focus goes back there first, and the key then moves it on as usual.
  const onMenuKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const list = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("[role=menuitem]"));
    const index = list.findIndex((item) => item === document.activeElement);
    const go = (next: number) => {
      event.preventDefault();
      list[(next + list.length) % list.length]?.focus();
    };
    if (event.key === "ArrowDown") go(index + 1);
    else if (event.key === "ArrowUp") go(index <= 0 ? list.length - 1 : index - 1);
    else if (event.key === "Home") go(0);
    else if (event.key === "End") go(list.length - 1);
    else if (event.key === "Tab") close(true);
  };

  const list = (
    <ul className="flex flex-col" role={dropdown ? "menu" : undefined} aria-label={m.open}>
      {items.map((item) => (
        <li key={item.id} role="none">
          <button
            type="button"
            role={dropdown ? "menuitem" : undefined}
            tabIndex={dropdown ? -1 : undefined}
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
    <span className={clsx("inline-flex", className)}>
      <button
        ref={button}
        type="button"
        aria-label={m.open}
        aria-haspopup={dropdown ? "menu" : "dialog"}
        aria-expanded={open}
        aria-controls={open && dropdown ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
        className={clsx("pressable relative flex items-center justify-center", TRIGGER[appearance])}
      >
        <MoreHorizontal className={appearance === "tag" ? "size-4" : "size-5"} aria-hidden />
      </button>
      {dropdown ? (
        open ? (
          createPortal(
            <div
              ref={panel}
              id={menuId}
              onKeyDown={onMenuKey}
              className="fixed top-0 left-0 z-40 max-h-[calc(100dvh-16px)] w-max max-w-[min(20rem,calc(100vw-16px))] min-w-64 overflow-y-auto rounded-xl border border-line-strong bg-elev p-1.5 shadow-[0_24px_60px_rgb(0_0_0/0.6)]"
            >
              {list}
            </div>,
            document.body,
          )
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
