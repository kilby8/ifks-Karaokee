/**
 * The tag editor from the original IKFS PC app: a sortable song table, batch
 * tag editing, and the field shifts that fix songs whose artist, title and
 * album landed in the wrong places.
 */
import type { TagRow, TagValues } from '../db/database';

export type Column = 'type' | 'artist' | 'title' | 'album' | 'disc_id' | 'year' | 'track_no' | 'file';

export const COLUMNS: { key: Column; label: string; width: number }[] = [
  { key: 'type', label: 'Type', width: 64 },
  { key: 'artist', label: 'Artist', width: 190 },
  { key: 'title', label: 'Title', width: 210 },
  { key: 'album', label: 'Album', width: 140 },
  { key: 'disc_id', label: 'Disc ID', width: 110 },
  { key: 'year', label: 'Year', width: 60 },
  { key: 'track_no', label: 'Track', width: 56 },
  { key: 'file', label: 'File name', width: 280 },
];

export const TAG_FIELDS: { key: keyof TagValues; label: string; placeholder: string }[] = [
  { key: 'artist', label: 'Artist', placeholder: 'Artist name' },
  { key: 'title', label: 'Title', placeholder: 'Song title' },
  { key: 'album', label: 'Album', placeholder: 'Album / manufacturer' },
  { key: 'disc_id', label: 'Disc ID', placeholder: 'Disc / catalogue ID' },
  { key: 'year', label: 'Year', placeholder: 'YYYY' },
  { key: 'track_no', label: 'Track #', placeholder: 'e.g. 1' },
];

export function fileNameOfRow(row: TagRow) {
  return row.source_path.split(/[\\/]/).pop() ?? row.source_path;
}

/** The format shown in the Type column: "MP3+G" becomes "CDG", the rest are upper case. */
export function typeLabel(row: TagRow) {
  if (row.extension === 'mp3+g') return 'MP3+G';
  return row.extension.split('+')[0].toUpperCase();
}

export function tagsOf(row: TagRow): TagValues {
  return {
    artist: row.artist,
    title: row.title,
    album: row.album ?? '',
    disc_id: row.disc_id ?? '',
    year: row.year ?? '',
    track_no: row.track_no ?? '',
  };
}

function cellText(row: TagRow, key: Column): string {
  if (key === 'type') return typeLabel(row);
  if (key === 'file') return fileNameOfRow(row);
  return String(row[key] ?? '');
}

export function cellValue(row: TagRow, key: Column) {
  return cellText(row, key);
}

/** Sorts like the original app: text A to Z (or Z to A), year and track as numbers. */
export function sortRows(rows: TagRow[], key: Column, dir: 'asc' | 'desc') {
  const numeric = key === 'year' || key === 'track_no';
  const sorted = [...rows].sort((a, b) => {
    const x = cellText(a, key);
    const y = cellText(b, key);
    if (numeric) {
      const nx = parseInt(x, 10);
      const ny = parseInt(y, 10);
      if (!isNaN(nx) || !isNaN(ny)) return (isNaN(nx) ? Infinity : nx) - (isNaN(ny) ? Infinity : ny);
    }
    return x.localeCompare(y, undefined, { sensitivity: 'base', numeric: true });
  });
  return dir === 'asc' ? sorted : sorted.reverse();
}

/** Search box: every word must appear in the artist, title, album, disc ID or file name. */
export function matchesSearch(row: TagRow, term: string) {
  const words = term.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [row.artist, row.title, row.album, row.disc_id, fileNameOfRow(row)].join(' ').toLowerCase();
  return words.every((w) => hay.includes(w));
}

export type Shift = 'left' | 'right' | 'swap';

export const SHIFTS: { id: Shift; label: string; help: string }[] = [
  { id: 'left', label: '◀ Shift Left', help: 'Title → Artist, Album → Title, Artist → Album' },
  { id: 'right', label: 'Shift Right ▶', help: 'Artist → Title, Title → Album, Album → Artist' },
  { id: 'swap', label: '↔ Swap Artist/Title', help: 'Swap Artist ↔ Title' },
];

/** The field shifts of the original app. */
export function shiftTags(tags: TagValues, shift: Shift): TagValues {
  const { artist, title, album } = tags;
  if (shift === 'left') return { ...tags, artist: title, title: album, album: artist };
  if (shift === 'right') return { ...tags, artist: album, title: artist, album: title };
  return { ...tags, artist: title, title: artist };
}

/**
 * What the edit box starts with: the song's tags, or for several songs each
 * field they all share, and blank where they differ.
 */
export function commonTags(rows: TagRow[]): { values: TagValues; mixed: Set<keyof TagValues> } {
  const all = rows.map(tagsOf);
  const values = { ...all[0] };
  const mixed = new Set<keyof TagValues>();
  for (const { key } of TAG_FIELDS) {
    if (all.some((t) => t[key] !== all[0][key])) {
      values[key] = '';
      mixed.add(key);
    }
  }
  return { values, mixed };
}

/**
 * Applies the edit box to each song. With several songs, a blank field keeps
 * each song's own value; with one song, what is typed is what is saved.
 */
export function applyEdit(rows: TagRow[], edited: TagValues): { id: string; tags: TagValues }[] {
  const several = rows.length > 1;
  return rows.map((row) => {
    const tags = tagsOf(row);
    for (const { key } of TAG_FIELDS) {
      const value = edited[key].trim();
      if (!several || value !== '') tags[key] = value;
    }
    return { id: row.id, tags };
  });
}

/** Click, Ctrl-click and Shift-click selection, as in the original app. */
export function clickSelect(
  selected: ReadonlySet<string>,
  orderedIds: string[],
  id: string,
  anchor: string | null,
  mods: { ctrl?: boolean; shift?: boolean }
): { selected: Set<string>; anchor: string } {
  if (mods.shift && anchor) {
    const a = orderedIds.indexOf(anchor);
    const b = orderedIds.indexOf(id);
    if (a >= 0 && b >= 0) {
      const range = orderedIds.slice(Math.min(a, b), Math.max(a, b) + 1);
      const next = mods.ctrl ? new Set(selected) : new Set<string>();
      range.forEach((r) => next.add(r));
      return { selected: next, anchor };
    }
  }
  if (mods.ctrl) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return { selected: next, anchor: id };
  }
  return { selected: new Set([id]), anchor: id };
}

export function formatBytes(bytes: number) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const n = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** n).toFixed(n === 0 ? 0 : 1)} ${units[n]}`;
}
