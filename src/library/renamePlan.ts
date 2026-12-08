/**
 * Bulk rename: gives every song's files one clean, consistent name, built from
 * the artist and title IKFS already read from the old name. A song's MP3 and
 * CDG (or LRC) get the same new name so they stay paired.
 */

export type NameStyle = 'artist-title' | 'disc-artist-title';

export type RenameTrack = {
  id: string;
  artist: string;
  title: string;
  source_path: string;
  cdg_path: string | null;
  lrc_path: string | null;
  disc_id: string | null;
};

export type FileMove = { from: string; to: string; toName: string };

export type RenamePlanItem = {
  trackId: string;
  /** "Oasis - Wonderwall" */
  newStem: string;
  moves: { source: FileMove; cdg: FileMove | null; lrc: FileMove | null };
};

const UNKNOWN = /^unknown (artist|title)$/i;

/** The name part of a path or URI (Android picker URIs keep the folder path URL-encoded). */
export function fileNameOf(uri: string): string {
  let decoded = uri;
  try {
    decoded = decodeURIComponent(uri);
  } catch {
    // not encoded
  }
  return decoded.split(/[\\/]/).pop() ?? decoded;
}

/** The folder part, used only to tell whether two files would land on the same name. */
function folderKeyOf(uri: string) {
  let decoded = uri;
  try {
    decoded = decodeURIComponent(uri);
  } catch {
    // not encoded
  }
  const cut = Math.max(decoded.lastIndexOf('/'), decoded.lastIndexOf('\\'));
  return decoded.slice(0, cut + 1).toLowerCase();
}

function stemOf(name: string) {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

function extensionOf(name: string) {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

/** Takes out characters Windows and Android refuse in file names, and tidies spaces. */
export function safeNamePart(value: string) {
  return value
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
}

const SMALL_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'vs']);

/**
 * "queen" -> "Queen". With `allowUpper`, "SWEET CAROLINE" -> "Sweet Caroline"
 * too (titles only: artists like ABBA and INXS are meant to be in capitals).
 * Names in mixed case are left as written.
 */
export function fixCase(value: string, allowUpper = false) {
  const lower = value === value.toLowerCase();
  const upper = value === value.toUpperCase() && allowUpper && value.trim().includes(' ');
  if (!lower && !upper) return value;
  if (!/[a-z]/i.test(value)) return value;
  return value
    .toLowerCase()
    .split(' ')
    .map((word, i) => (i > 0 && SMALL_WORDS.has(word) ? word : word.replace(/^(\W*)(\w)/, (_, p: string, c: string) => p + c.toUpperCase())))
    .join(' ');
}

/** "Oasis - Wonderwall", or "SC8123-05 - Oasis - Wonderwall". Null when the song name is unknown. */
export function cleanStem(track: RenameTrack, style: NameStyle): string | null {
  const artist = fixCase(safeNamePart(track.artist));
  const title = fixCase(safeNamePart(track.title), true);
  if (!artist || !title || UNKNOWN.test(artist) || UNKNOWN.test(title)) return null;
  const disc = track.disc_id ? safeNamePart(track.disc_id).toUpperCase() : '';
  const stem = style === 'disc-artist-title' && disc ? `${disc} - ${artist} - ${title}` : `${artist} - ${title}`;
  return stem.slice(0, 180).trim();
}

function swapName(path: string, newName: string) {
  // Plain paths only: Android picker URIs are renamed by the platform, which works out their new URI.
  const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return path.slice(0, cut + 1) + newName;
}

/**
 * Plans the renames. Songs that already have the clean name, or whose artist
 * or title is unknown, are left out. When two songs would get the same name in
 * the same folder, or a name is already taken there, a number is added:
 * "Oasis - Wonderwall (2)".
 */
export function planRenames(tracks: RenameTrack[], style: NameStyle): RenamePlanItem[] {
  // Every song name (file name without extension) already in each folder. Two
  // songs must not share one, even with different extensions: the scan pairs
  // files by name, so "X.mp3" and "X.mp4" would merge into one song.
  const taken = new Map<string, Set<string>>();
  const take = (uri: string, name: string) => {
    const key = folderKeyOf(uri);
    if (!taken.has(key)) taken.set(key, new Set());
    taken.get(key)!.add(name.toLowerCase());
  };
  for (const t of tracks) {
    for (const p of [t.source_path, t.cdg_path, t.lrc_path]) if (p) take(p, stemOf(fileNameOf(p)));
  }

  const plan: RenamePlanItem[] = [];
  for (const t of tracks) {
    const base = cleanStem(t, style);
    if (!base) continue;
    const files = [t.source_path, t.cdg_path, t.lrc_path];
    const currentStem = stemOf(fileNameOf(t.source_path));
    if (currentStem === base) continue;

    const folder = folderKeyOf(t.source_path);
    const names = taken.get(folder)!;
    // Its own current name doesn't count as taken.
    const free = (stem: string) => !names.has(stem.toLowerCase()) || stem.toLowerCase() === currentStem.toLowerCase();
    let stem = base;
    for (let n = 2; !free(stem); n++) stem = `${base} (${n})`;
    if (stem === currentStem) continue;

    const move = (p: string | null): FileMove | null => {
      if (!p) return null;
      const toName = `${stem}.${extensionOf(fileNameOf(p))}`;
      return { from: p, to: swapName(p, toName), toName };
    };
    names.add(stem.toLowerCase());
    plan.push({ trackId: t.id, newStem: stem, moves: { source: move(t.source_path)!, cdg: move(t.cdg_path), lrc: move(t.lrc_path) } });
  }
  return plan;
}
