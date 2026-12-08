/**
 * Duplicate finder: the same song ripped from several discs or brands.
 * Songs match on a loose artist + title key, so "The Beatles - Let It Be" and
 * "Beatles, The - Let it be (feat. Billy Preston)" count as one song.
 */

export type DuplicateCandidate = {
  id: string;
  artist: string;
  title: string;
  /** Song format: "mp3+g", "zip", "mp4" ... */
  extension: string;
  source_path: string;
  disc_id: string | null;
  play_count: number;
};

export type DuplicateGroup<T extends DuplicateCandidate = DuplicateCandidate> = {
  key: string;
  /** Best copy first: the one the finder suggests keeping. */
  copies: T[];
};

const UNKNOWN_ARTIST = 'unknown artist';

function plain(value: string) {
  return value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // accents: "Beyoncé" = "Beyonce"
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '') // "Don't" = "Dont"
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function normalizeArtist(artist: string) {
  let a = plain(artist.replace(/\s+(feat\.?|ft\.?|featuring)\s.*$/i, ''));
  a = a.replace(/^the /, '').replace(/ the$/, ''); // "The Killers" = "Killers, The"
  return a;
}

export function normalizeTitle(title: string) {
  const t = title
    .replace(/[([]\s*(feat\.?|ft\.?|featuring)\s[^)\]]*[)\]]/gi, '')
    .replace(/\s+(feat\.?|ft\.?|featuring)\s.*$/i, '');
  return plain(t).replace(/^the /, '');
}

/** Same key = same song. Null when the artist is unknown: a title alone is too weak to call a duplicate. */
export function songKey(artist: string, title: string): string | null {
  const a = normalizeArtist(artist);
  const t = normalizeTitle(title);
  if (!t || !a || plain(artist) === UNKNOWN_ARTIST) return null;
  return `${a}|${t}`;
}

/** Higher is better: graphics + audio beat audio alone. */
const FORMAT_RANK: Record<string, number> = {
  'mp3+g': 60,
  zip: 55,
  mp4: 50,
  mkv: 48,
  webm: 46,
  avi: 44,
  'mp3+lrc': 30,
  'm4a+lrc': 30,
  'wav+lrc': 30,
  'ogg+lrc': 30,
  mp3: 10,
  m4a: 10,
  wav: 10,
  ogg: 10,
  cdg: 0, // graphics with no audio cannot be played
};

function rankCopy(c: DuplicateCandidate) {
  return FORMAT_RANK[c.extension] ?? 20;
}

/** Best copy to keep: playable format first, then the one singers have used most, then one with a disc code. */
export function compareCopies(a: DuplicateCandidate, b: DuplicateCandidate) {
  return (
    rankCopy(b) - rankCopy(a) ||
    (b.play_count || 0) - (a.play_count || 0) ||
    Number(!!b.disc_id) - Number(!!a.disc_id) ||
    a.source_path.localeCompare(b.source_path)
  );
}

/** Every song that appears more than once, best copy first, groups sorted by artist and title. */
export function findDuplicateGroups<T extends DuplicateCandidate>(tracks: T[]): DuplicateGroup<T>[] {
  const byKey = new Map<string, T[]>();
  for (const track of tracks) {
    const key = songKey(track.artist, track.title);
    if (!key) continue;
    const list = byKey.get(key);
    if (list) list.push(track);
    else byKey.set(key, [track]);
  }
  const groups: DuplicateGroup<T>[] = [];
  for (const [key, copies] of byKey) {
    if (copies.length > 1) groups.push({ key, copies: [...copies].sort(compareCopies) });
  }
  return groups.sort((a, b) => a.key.localeCompare(b.key));
}

/** The ids of every copy except the suggested keeper of each group. */
export function extraCopyIds(groups: DuplicateGroup[]): string[] {
  return groups.flatMap((g) => g.copies.slice(1).map((c) => c.id));
}

/** Short label for a copy, so the KJ can tell them apart: "MP3+G · SC8123-05". */
export function copyLabel(c: DuplicateCandidate) {
  const parts = [c.extension.toUpperCase()];
  if (c.disc_id) parts.push(c.disc_id);
  if (c.play_count) parts.push(`sung ${c.play_count}×`);
  return parts.join(' · ');
}
