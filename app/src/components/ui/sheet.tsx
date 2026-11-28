"use client";

import type { ReactNode } from "react";
import { Drawer } from "vaul";

type SheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** A small mark before the title, e.g. the icon of a post's kind in its colour. */
  icon?: ReactNode;
  description?: string;
  children: ReactNode;
  /** Pinned below the scrolling content: the action of the sheet. */
  footer?: ReactNode;
};

/**
 * Bottom sheet for every focused task (wallet, contribute, tip, confirm). Dragging, velocity
 * dismissal, focus trapping and Escape handling come from Vaul.
 */
export function Sheet({ open, onOpenChange, title, icon, description, children, footer }: SheetProps) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/70" />
        <Drawer.Content
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-b-0 border-line bg-elev outline-none"
          aria-describedby={description ? undefined : ""}
        >
          <div className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-white/20" aria-hidden />
          <div className="flex-1 overflow-y-auto overscroll-contain px-5 pt-4 pb-5">
            <Drawer.Title className="display flex items-center gap-2.5 text-2xl">
              {icon ? <span className="flex shrink-0 [&>svg]:size-5" aria-hidden>{icon}</span> : null}
              <span className="min-w-0">{title}</span>
            </Drawer.Title>
            {description ? (
              <Drawer.Description className="mt-2 text-[15px] leading-snug text-muted">
                {description}
              </Drawer.Description>
            ) : null}
            <div className="mt-5">{children}</div>
          </div>
          {footer ? (
            <div className="shrink-0 border-t border-line bg-elev px-5 pt-4 pb-[calc(1rem+var(--safe-bottom))]">
              {footer}
            </div>
          ) : (
            <div className="pb-safe" />
          )}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
