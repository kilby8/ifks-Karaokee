/**
 * Organize into folders: moves every song's files into a folder per artist
 * ("Oasis/"), or per first letter and artist ("O/Oasis/"), inside the karaoke
 * folder. File names do not change, and an MP3 moves with its CDG or LRC.
 */
import { fileNameOf, fixCase, safeNamePart } from './renamePlan';

export type FolderStyle = 'artist' | 'letter-artist';

export type OrganizeTrack = {
  id: string;
  artist: string;
  title: string;
  source_path: string;
  cdg_path: string | null;
  lrc_path: string | null;
};

export type OrganizePlanItem = {
  trackId: string;
  /** Folder names under the karaoke folder, outermost first: ["O", "Oasis"]. */
  folders: string[];
  /** Main file first, then its CDG and LRC if it has them. */
  files: string[];
  cdg_path: string | null;
  lrc_path: string | null;
};

/** "The Beatles" sorts under B, like in a record shop. */
export function sortName(artist: string) {
  return artist.replace(/^the\s+/i, '');
}

export function artistFolder(artist: string): string | null {
  const name = fixCase(safeNamePart(artist));
  if (!name || /^unknown artist$/i.test(name)) return null;
  return name.slice(0, 100).trim();
}

/** "A" to "Z", or "#" for artists starting with a number or symbol. */
export function letterFolder(artist: string) {
  const first = sortName(artist)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .charAt(0)
    .toUpperCase();
  return /[A-Z]/.test(first) ? first : '#';
}

export function targetFolders(artist: string, style: FolderStyle): string[] | null {
  const name = artistFolder(artist);
  if (!name) return null;
  return style === 'letter-artist' ? [letterFolder(name), name] : [name];
}

/** The folders between the karaoke folder and the file, from a path or picker URI. */
export function foldersUnderRoot(rootUri: string, fileUri: string): string[] | null {
  const decode = (s: string) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  };
  const root = decode(rootUri).replace(/[\\/]+$/, '');
  const file = decode(fileUri);
  // Android picker URIs: content://…/tree/primary:Karaoke/document/primary:Karaoke/O/Oasis/x.mp3
  const docAt = file.indexOf('/document/');
  if (docAt >= 0 && root.includes('/tree/')) {
    const treeId = root.slice(root.indexOf('/tree/') + 6);
    const docId = file.slice(docAt + 10);
    if (!docId.startsWith(treeId + '/')) return null;
    return docId.slice(treeId.length + 1).split('/').slice(0, -1);
  }
  if (!file.toLowerCase().startsWith(root.toLowerCase() + '/') && !file.toLowerCase().startsWith(root.toLowerCase() + '\\')) {
    return null;
  }
  return file.slice(root.length + 1).split(/[\\/]/).slice(0, -1);
}

/**
 * Plans the moves. Songs already in the right folder, songs with no known
 * artist, and songs outside the karaoke folder are left alone. A song is also
 * skipped when its target folder already holds a song with the same file name.
 */
export function planOrganize(rootUri: string, tracks: OrganizeTrack[], style: FolderStyle): OrganizePlanItem[] {
  // File names each target folder will hold, so two moves never collide.
  const inFolder = new Map<string, Set<string>>();
  const keyOf = (folders: string[]) => folders.join('/').toLowerCase();
  const filesOf = (t: OrganizeTrack) => [t.source_path, t.cdg_path, t.lrc_path].filter((p): p is string => Boolean(p));

  for (const t of tracks) {
    const where = foldersUnderRoot(rootUri, t.source_path);
    if (!where) continue;
    const key = keyOf(where);
    if (!inFolder.has(key)) inFolder.set(key, new Set());
    for (const p of filesOf(t)) inFolder.get(key)!.add(fileNameOf(p).toLowerCase());
  }

  const plan: OrganizePlanItem[] = [];
  for (const t of tracks) {
    const where = foldersUnderRoot(rootUri, t.source_path);
    const folders = targetFolders(t.artist, style);
    if (!where || !folders) continue;
    if (keyOf(where) === keyOf(folders)) continue;
    const key = keyOf(folders);
    const names = inFolder.get(key) ?? new Set<string>();
    const files = filesOf(t);
    if (files.some((p) => names.has(fileNameOf(p).toLowerCase()))) continue;
    for (const p of files) names.add(fileNameOf(p).toLowerCase());
    inFolder.set(key, names);
    plan.push({ trackId: t.id, folders, files, cdg_path: t.cdg_path, lrc_path: t.lrc_path });
  }
  return plan;
}
