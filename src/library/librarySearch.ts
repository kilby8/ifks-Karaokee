/**
 * Library cleanup search. Unlike song search (fuzzy, for singers), this is a
 * plain "contains" match over the original file names as well as artist and
 * title, so tags that song search ignores — "Instrumental", "[MP3+G]",
 * "(Karaoke Version)", a disc code — can be found and cleaned up in bulk.
 */
export function libraryWords(term: string): string[] {
  return term
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean);
}

const HAYSTACK = "lower(file_names || ' ' || artist || ' ' || title)";

export function buildLibraryFilter(term: string): { where: string; params: string[] } {
  const words = libraryWords(term);
  if (!words.length) return { where: '1 = 1', params: [] };
  return {
    // instr() avoids LIKE wildcards: "100%" or "a_b" are matched literally.
    where: words.map(() => `instr(${HAYSTACK}, ?) > 0`).join(' AND '),
    params: words,
  };
}

/** Same rule as the SQL filter, for tests and in-memory lists. */
export function matchesLibraryTerm(
  track: { file_names: string; artist: string; title: string },
  term: string
): boolean {
  const haystack = `${track.file_names} ${track.artist} ${track.title}`.toLowerCase();
  return libraryWords(term).every((word) => haystack.includes(word));
}
