"use client";

import { clsx } from "clsx";
import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";

import { AppLink as Link } from "@/components/ui/sensitive";
import { useT } from "@/lib/client/i18n";

/**
 * The building blocks of every settings section: a header, labelled groups, and rows that
 * pair a setting with its control. Rows sit between hairlines, like the rest of the app's data.
 */

/** Title of the open section. On phones it carries the way back to the list of sections. */
export function SettingsHeader({ title, description }: { title: string; description?: ReactNode }) {
  const t = useT();
  return (
    <header className="mb-8">
      <Link
        href="/settings"
        className="pressable -ml-2 mb-4 inline-flex h-9 items-center gap-1 rounded-full pr-3 pl-1.5 text-[14px] font-medium text-muted hover:bg-white/6 hover:text-ink lg:hidden"
      >
        <ChevronLeft className="size-5" aria-hidden />
        {t.settingsNav.back}
      </Link>
      <h1 className="display text-[34px] wrap-anywhere sm:text-[40px]">{title}</h1>
      {description ? (
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-muted">{description}</p>
      ) : null}
    </header>
  );
}

/** A labelled group of rows. The title is a label, not a heading: the rows carry the weight. */
export function SettingsGroup({
  title,
  id,
  children,
  className,
}: {
  title: string;
  id?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={clsx("mt-10 scroll-mt-24 first:mt-0", className)} data-setting={id ? "" : undefined}>
      <h2 className="eyebrow border-b border-line pb-2.5 text-faint wrap-anywhere">{title}</h2>
      <div>{children}</div>
    </section>
  );
}

/**
 * One setting: what it is, what it changes, and its control. Stacks on phones. `id` makes it
 * a target of the settings search (`/settings/<section>#<id>`).
 */
export function SettingsRow({
  id,
  label,
  hint,
  children,
  wide = false,
  inline = false,
}: {
  id?: string;
  label: string;
  hint?: ReactNode;
  children?: ReactNode;
  /** The control gets the full width under the text, also on wide screens. */
  wide?: boolean;
  /** A small control (a switch) stays beside the text, also on phones. */
  inline?: boolean;
}) {
  return (
    <div
      id={id}
      data-setting={id ? "" : undefined}
      className={clsx(
        "flex scroll-mt-24 border-b border-line py-4",
        inline
          ? "flex-row items-center justify-between gap-4 sm:gap-6"
          : "flex-col gap-3",
        !wide && !inline && "sm:flex-row sm:items-center sm:justify-between sm:gap-6",
      )}
    >
      <div className="min-w-0">
        <p className="text-[15px] font-medium wrap-anywhere">{label}</p>
        {hint ? <div className="mt-0.5 text-[13px] leading-snug text-muted">{hint}</div> : null}
      </div>
      {children ? (
        <div className={clsx("shrink-0", !wide && !inline && "sm:w-60")}>{children}</div>
      ) : null}
    </div>
  );
}

/** A short paragraph between rows. */
export function SettingsNote({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={clsx("py-4 text-[14px] leading-relaxed text-muted", className)}>{children}</p>;
}
