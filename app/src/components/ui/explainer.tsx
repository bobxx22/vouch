"use client";

import { clsx } from "clsx";
import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import { Sheet } from "@/components/ui/sheet";
import { useMediaQuery } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";

/** Wide screens with a mouse get a popover; phones and tablets a bottom sheet. */
const POPOVER_QUERY = "(min-width: 768px) and (pointer: fine)";

/**
 * A trigger that explains something: a small popover next to it on a computer, a bottom sheet
 * on a phone (where a popover would be cramped and easy to miss). The trigger is the child
 * content; `title` and `children` are the explanation.
 */
export function Explainer({
  trigger,
  label,
  title,
  children,
  className,
}: {
  /** What is shown inline and pressed. */
  trigger: ReactNode;
  /** Accessible name of the trigger ("What is reliability?"). */
  label: string;
  title: string;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const popover = useMediaQuery(POPOVER_QUERY);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [alignEnd, setAlignEnd] = useState(false);
  const panelId = useId();
  const t = useT();

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) button.current?.focus();
  };

  // A popover that would run off the right edge opens towards the left instead.
  useLayoutEffect(() => {
    if (!open || !popover || !button.current) return;
    const rect = button.current.getBoundingClientRect();
    setAlignEnd(rect.left + 336 > window.innerWidth - 16);
  }, [open, popover]);

  // Outside presses and Escape close the popover; the sheet handles both by itself.
  useEffect(() => {
    if (!open || !popover) return;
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
  }, [open, popover]);

  return (
    <span className={clsx("relative inline-flex", className)}>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open && popover ? panelId : undefined}
        aria-haspopup="dialog"
        onClick={() => setOpen((value) => !value)}
        className="pressable -mx-1.5 inline-flex items-baseline gap-1.5 rounded-md px-1.5 py-0.5 text-left hover:bg-white/6"
      >
        {trigger}
      </button>
      {popover ? (
        open ? (
          <div
            ref={panel}
            id={panelId}
            role="dialog"
            aria-label={title}
            className={clsx(
              "absolute top-full z-30 mt-2 w-80 rounded-xl border border-line-strong bg-elev p-4 shadow-[0_24px_60px_rgb(0_0_0/0.6)]",
              alignEnd ? "right-0" : "left-0",
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-[15px] font-medium">{title}</h3>
              <button
                type="button"
                onClick={() => close(true)}
                aria-label={t.reputation.close}
                className="pressable -mt-1 -mr-1 flex size-7 shrink-0 items-center justify-center rounded-md text-muted hover:bg-white/6 hover:text-ink"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
            <div className="mt-2">{children}</div>
          </div>
        ) : null
      ) : (
        <Sheet open={open} onOpenChange={setOpen} title={title}>
          {children}
        </Sheet>
      )}
    </span>
  );
}
