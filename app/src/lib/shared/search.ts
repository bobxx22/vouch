/**
 * Search text: how a query and the searched text are made comparable, how a query is made safe
 * for a LIKE pattern, and where a match lies in the original text (for highlighting).
 *
 * Case is folded here rather than by the database: Postgres folds case for ILIKE according to
 * the database's locale, and the embedded development database runs in the C locale, where
 * "Собака" and "собака" are different words. The app stores a folded copy of what is searched
 * (`search_text`) and folds the query the same way, so plain LIKE finds the same rows in every
 * deployment. "Ё" is folded into "Е", because Russian text uses either for the same word.
 *
 * No browser or server imports: the API, the feed and the tests share it.
 */

/** Longest query the API accepts, in characters. */
export const SEARCH_MAX_CHARS = 64;

export function normalizeSearch(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * A query as the inside of a LIKE pattern, with the pattern's own characters escaped: a search
 * for "100%" or "my_name" looks for those characters instead of matching everything. Use with
 * `like $n escape '\'`.
 */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** `%query%` for a LIKE on a folded column. */
export function containsPattern(query: string): string {
  return `%${escapeLike(normalizeSearch(query))}%`;
}

const REGEX_SPECIAL = /[.*+?^${}()|[\]\\/-]/g;

/**
 * Where the query occurs in a text, as [start, end) offsets into the text as written, for
 * highlighting. Case-insensitive, "е" and "ё" alike, any run of spaces for a space.
 */
export function matchRanges(text: string, query: string): [number, number][] {
  const needle = normalizeSearch(query);
  if (!needle) return [];
  const source = Array.from(needle)
    .map((char) => {
      if (char === "е") return "[еёЕЁ]";
      if (char === " ") return "\\s+";
      return char.replace(REGEX_SPECIAL, "\\$&");
    })
    .join("");
  const ranges: [number, number][] = [];
  for (const match of text.matchAll(new RegExp(source, "giu"))) {
    if (match[0].length === 0) continue;
    ranges.push([match.index, match.index + match[0].length]);
  }
  return ranges;
}
