"use client";

import { clsx } from "clsx";
import { ChevronRight, Search, X } from "lucide-react";
import { useSelectedLayoutSegment } from "next/navigation";
import { type ReactNode, useEffect, useId, useMemo, useState } from "react";

import { AppLink as Link } from "@/components/ui/sensitive";
import { useUnreadCount } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import {
  DEFAULT_SETTINGS_SECTION,
  isSettingsSection,
  SETTINGS_SECTIONS,
  type SettingsSectionId,
} from "@/lib/shared/settings";

import { SECTION_ICONS, searchSettings, settingsIndex } from "./catalog";

/**
 * The frame of `/settings` and `/settings/<section>`.
 *
 * Wide screens: the sections on the left, the open one on the right (`/settings` shows the
 * first). Phones: `/settings` is the list of sections, and each section is a page of its own
 * with a way back. One layout serves both, so the list keeps its place and its search while
 * sections change.
 */
export function SettingsShell({ children }: { children: ReactNode }) {
  const segment = useSelectedLayoutSegment();
  const open = segment && isSettingsSection(segment) ? segment : null;
  const t = useT();
  useTargetHighlight(open);

  return (
    <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-12 xl:grid-cols-[16rem_minmax(0,1fr)] xl:gap-16">
      <aside className={clsx("lg:sticky lg:top-[4.75rem] lg:self-start", open && "max-lg:hidden")}>
        {/* On phones the list is the page, so it carries the page's title. */}
        <h1 className="display mb-6 text-[34px] lg:hidden">{t.settingsNav.title}</h1>
        <p className="eyebrow mb-4 hidden text-faint lg:block">{t.settingsNav.title}</p>
        <SettingsNav open={open} />
      </aside>
      <div className={clsx("min-w-0", !open && "max-lg:hidden")}>{children}</div>
    </div>
  );
}

function SettingsNav({ open }: { open: SettingsSectionId | null }) {
  const t = useT();
  const unread = useUnreadCount();
  const [query, setQuery] = useState("");
  const inputId = useId();
  const index = useMemo(() => settingsIndex(t), [t]);
  const results = useMemo(() => searchSettings(index, query), [index, query]);
  const searching = query.trim().length > 0;

  return (
    <div>
      <label htmlFor={inputId} className="sr-only">
        {t.settingsNav.search}
      </label>
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-faint"
          aria-hidden
        />
        <input
          id={inputId}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") setQuery("");
          }}
          placeholder={t.settingsNav.search}
          autoComplete="off"
          enterKeyHint="search"
          maxLength={64}
          className="block h-11 w-full min-w-0 rounded-lg border border-line-strong bg-white/4 pr-10 pl-10 text-ink outline-none placeholder:text-faint focus:border-white/70 [&::-webkit-search-cancel-button]:hidden"
        />
        {searching ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label={t.settingsNav.clearSearch}
            className="pressable absolute top-1/2 right-1.5 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-muted hover:text-ink"
          >
            <X className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>

      {searching ? (
        results.length === 0 ? (
          <p className="mt-4 text-[14px] leading-snug text-muted" role="status">
            {t.settingsNav.noResults(query.trim())}
          </p>
        ) : (
          <ul className="mt-3 flex flex-col" aria-label={t.settingsNav.resultsAria}>
            {results.map((entry) => (
              <li key={`${entry.section}#${entry.anchor}`}>
                <Link
                  href={`/settings/${entry.section}${entry.anchor ? `#${entry.anchor}` : ""}`}
                  onClick={() => {
                    setQuery("");
                    // Same section: nothing re-renders, so the row is marked from here.
                    if (entry.anchor && entry.section === open) {
                      window.setTimeout(() => highlightSetting(entry.anchor), 60);
                    }
                  }}
                  className="pressable flex w-full items-center gap-3 border-b border-line py-3 text-left focus-visible:-outline-offset-2"
                >
                  <span className="shrink-0 text-muted">{SECTION_ICONS[entry.section]("size-[18px]")}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium">{entry.label}</span>
                    <span className="block truncate text-[12px] text-faint">
                      {t.settingsNav.sections[entry.section].title}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )
      ) : (
        <nav aria-label={t.settingsNav.sectionsAria} className="mt-3">
          {/* Phones: rows with a line of what is inside. Wide screens: a compact list like the rail. */}
          <ul className="flex flex-col lg:gap-0.5">
            {SETTINGS_SECTIONS.map((id) => {
              const section = t.settingsNav.sections[id];
              const current = open === id;
              // `/settings` on a wide screen shows the first section next to the list.
              const shown = current || (open === null && id === DEFAULT_SETTINGS_SECTION);
              return (
                <li key={id}>
                  <Link
                    href={`/settings/${id}`}
                    aria-current={current ? "page" : undefined}
                    className={clsx(
                      "pressable flex w-full items-center gap-4 border-b border-line py-4 text-left focus-visible:-outline-offset-2",
                      "lg:min-h-11 lg:gap-3 lg:rounded-lg lg:border-0 lg:px-3 lg:py-2.5",
                      shown
                        ? "lg:bg-white/8 lg:text-ink"
                        : "lg:text-muted lg:hover:bg-white/5 lg:hover:text-ink",
                    )}
                  >
                    <span className="shrink-0 text-muted lg:text-current">
                      {SECTION_ICONS[id]("size-5 lg:size-[18px]")}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[16px] font-medium lg:text-[15px] lg:leading-snug">
                        {section.title}
                      </span>
                      <span className="block text-[13px] leading-snug text-muted lg:hidden">
                        {section.hint}
                      </span>
                    </span>
                    {id === "notifications" && unread > 0 ? (
                      <UnreadBadge count={unread} label={t.notifications.unreadCount(unread)} />
                    ) : null}
                    <ChevronRight className="size-5 shrink-0 text-muted lg:hidden" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </div>
  );
}

/** The count of unread notifications: a small green pill (green is the colour of state). */
export function UnreadBadge({ count, label }: { count: number; label: string }) {
  return (
    <span
      aria-label={label}
      className="nums inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-green px-1.5 text-[11px] font-semibold text-black"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

/** Brings a setting into view and marks it for a moment (the target of a search result). */
function highlightSetting(id: string): void {
  const element = document.getElementById(id);
  if (!element?.hasAttribute("data-setting")) return;
  // A question or a policy that folds opens when a search result points at it.
  if (element instanceof HTMLDetailsElement) element.open = true;
  element.scrollIntoView({ block: "start" });
  element.removeAttribute("data-highlight");
  // A frame without the mark restarts its animation when the same row is picked twice.
  window.requestAnimationFrame(() => {
    element.setAttribute("data-highlight", "");
    window.setTimeout(() => element.removeAttribute("data-highlight"), 1600);
  });
}

/**
 * A search result leads to `/settings/<section>#<setting>`. Client-side navigation does not
 * move `:target`, so the row is found here once the section has rendered.
 */
function useTargetHighlight(open: SettingsSectionId | null): void {
  useEffect(() => {
    const fromHash = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (id) highlightSetting(id);
    };
    const frame = window.requestAnimationFrame(fromHash);
    window.addEventListener("hashchange", fromHash);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", fromHash);
    };
  }, [open]);
}
