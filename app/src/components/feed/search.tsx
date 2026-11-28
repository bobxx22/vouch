"use client";

import { useQuery } from "@tanstack/react-query";
import { clsx } from "clsx";
import { Search, X } from "lucide-react";
import { createContext, type ReactNode, type RefObject, useContext, useMemo } from "react";

import { Avatar } from "@/components/ui/avatar";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { AppLink as Link } from "@/components/ui/sensitive";
import { api } from "@/lib/client/api";
import { formatCount, handleOf } from "@/lib/client/format";
import { MASK, maskIfStreamer, useStreamer } from "@/lib/client/streamer";
import { useT } from "@/lib/client/i18n";
import { matchRanges, normalizeSearch, SEARCH_MAX_CHARS } from "@/lib/shared/search";
import type { PersonDto } from "@/lib/shared/types";

/**
 * Search in the feed: the field, the people results, and the highlighting of matches. The
 * active query is shared through a context, so cards and tiles can mark what matched without
 * every layer of the feed passing it along.
 */

const SearchQuery = createContext("");

export function SearchQueryProvider({ query, children }: { query: string; children: ReactNode }) {
  return <SearchQuery.Provider value={query}>{children}</SearchQuery.Provider>;
}

/** The words being searched for, or "" outside a search. */
export function useSearchQuery(): string {
  return useContext(SearchQuery);
}

/** A text with every occurrence of the active query marked. */
export function Highlight({ text: raw }: { text: string }) {
  const query = useSearchQuery();
  // Streamer mode: addresses, @handles and amounts in the text are replaced first.
  const streamer = useStreamer();
  const text = streamer ? maskIfStreamer(raw) : raw;
  const parts = useMemo(() => {
    const ranges = query ? matchRanges(text, query) : [];
    if (ranges.length === 0) return null;
    const out: ReactNode[] = [];
    let cursor = 0;
    ranges.forEach(([start, end], index) => {
      if (start > cursor) out.push(text.slice(cursor, start));
      out.push(
        <mark key={index} className="rounded-[3px] bg-purple/45 px-px text-inherit">
          {text.slice(start, end)}
        </mark>,
      );
      cursor = end;
    });
    if (cursor < text.length) out.push(text.slice(cursor));
    return out;
  }, [text, query]);
  return <>{parts ?? text}</>;
}

/** The search box: a magnifier, the field, and a button that clears it. */
export function SearchField({
  value,
  onChange,
  inputRef,
  placeholder,
  className,
  autoFocus = false,
}: {
  value: string;
  onChange: (value: string) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  placeholder: string;
  className?: string;
  autoFocus?: boolean;
}) {
  const t = useT();
  return (
    <form
      role="search"
      className={clsx(
        "relative flex h-[38px] min-w-0 items-center rounded-[10px] border border-line bg-white/4 transition-colors duration-200 focus-within:border-white/60",
        className,
      )}
      onSubmit={(event) => {
        event.preventDefault();
        // On a phone, "Search" on the keyboard puts it away; the results are already there.
        inputRef?.current?.blur();
      }}
    >
      <Search className="pointer-events-none ml-3 size-4 shrink-0 text-faint" aria-hidden />
      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value.slice(0, SEARCH_MAX_CHARS))}
        maxLength={SEARCH_MAX_CHARS}
        placeholder={placeholder}
        aria-label={t.feed.search}
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        autoFocus={autoFocus}
        // The platform's own clear button is replaced by ours, the same in every browser.
        className="h-full min-w-0 flex-1 bg-transparent px-2.5 text-ink outline-none placeholder:text-faint [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          aria-label={t.feed.clearSearch}
          onClick={() => {
            onChange("");
            inputRef?.current?.focus();
          }}
          className="pressable mr-1 flex size-8 shrink-0 items-center justify-center rounded-lg text-muted hover:text-ink"
        >
          <X className="size-4" aria-hidden />
        </button>
      ) : null}
    </form>
  );
}

export function usePeopleSearch(query: string) {
  const needle = normalizeSearch(query);
  return useQuery({
    queryKey: ["people-search", needle],
    queryFn: () => api.searchPeople(needle),
    enabled: needle.length > 0,
    staleTime: 30_000,
    select: (data) => data.people,
  });
}

/** People whose @username or name matches, as rows that open their profiles. */
export function PeopleResults({ query }: { query: string }) {
  const t = useT();
  const people = usePeopleSearch(query);
  if (people.isLoading) {
    return (
      <div className="flex flex-col gap-4 pt-2" aria-hidden>
        {Array.from({ length: 3 }, (_, index) => (
          <div key={index} className="flex items-center gap-3">
            <Skeleton className="size-12 shrink-0 rounded-full" />
            <div className="flex-1">
              <Skeleton className="h-4 w-36 rounded-sm" />
              <Skeleton className="mt-2 h-3 w-24 rounded-sm" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  const list = people.data ?? [];
  if (list.length === 0) {
    return (
      <EmptyState title={t.feed.noPeopleTitle(query.trim())}>{t.feed.noPeopleBody}</EmptyState>
    );
  }
  return (
    <ul className="flex flex-col border-t border-line">
      {list.map((person) => (
        <li key={person.wallet}>
          <PersonRow person={person} />
        </li>
      ))}
    </ul>
  );
}

function PersonRow({ person }: { person: PersonDto }) {
  const t = useT();
  const streamer = useStreamer();
  return (
    <Link
      href={`/u/${person.username ?? person.wallet}`}
      className="flex items-center gap-3 border-b border-line py-3.5 transition-colors duration-200 hover:bg-white/3 focus-visible:-outline-offset-2"
    >
      <Avatar author={person} size={48} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium">
          {streamer ? (
            handleOf(person)
          ) : person.username ? (
            <>
              @<Highlight text={person.username} />
            </>
          ) : (
            person.wallet
          )}
        </span>
        <span className="block truncate text-[13px] text-muted">
          {person.displayName && !streamer ? <Highlight text={person.displayName} /> : null}
          {person.displayName && !streamer && person.bio ? " · " : null}
          {person.bio && !streamer ? person.bio : null}
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className="stat block text-[17px]">{streamer ? MASK : formatCount(person.followers)}</span>
        <span className="eyebrow block text-faint">{t.feed.followersShort(person.followers)}</span>
      </span>
    </Link>
  );
}
