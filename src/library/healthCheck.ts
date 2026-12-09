/**
 * Library health check: songs that will let the KJ down mid-show. The quick
 * check uses only what the library already knows; the file check opens every
 * file, so it takes a while on a big library.
 */
import { readZipSong } from './zipSong';

export type HealthTrack = {
  id: string;
  artist: string;
  title: string;
  /** Song format: "mp3+g", "zip", "mp4", "mp3" ... */
  extension: string;
  source_path: string;
  cdg_path: string | null;
  lrc_path: string | null;
};

export type IssueKind = 'missing' | 'empty' | 'broken-zip' | 'cdg-only' | 'no-lyrics' | 'unknown-name';

export const ISSUE_INFO: Record<IssueKind, { title: string; help: string; removeByDefault: boolean }> = {
  missing: {
    title: 'File is gone',
    help: 'The file was moved or deleted outside IKFS. Remove it from the library, or rescan if you moved the folder.',
    removeByDefault: true,
  },
  empty: {
    title: 'Empty file',
    help: 'The file has nothing in it (0 bytes), usually a failed copy or download. It cannot play.',
    removeByDefault: true,
  },
  'broken-zip': {
    title: 'Broken zip',
    help: 'The zip is damaged or has no music in it. It will not play.',
    removeByDefault: true,
  },
  'cdg-only': {
    title: 'Lyrics with no music',
    help: 'A CDG file with no MP3 next to it. Put the matching MP3 in the same folder with the same name.',
    removeByDefault: false,
  },
  'no-lyrics': {
    title: 'Music with no lyrics',
    help: 'Audio with no CDG or LRC, so singers see nothing on screen. Fine for filler music; check it is not a karaoke track missing its CDG.',
    removeByDefault: false,
  },
  'unknown-name': {
    title: 'Name not understood',
    help: 'IKFS could not tell artist from title in the file name, so singers searching by artist will not find it. Rename the file "Artist - Title".',
    removeByDefault: false,
  },
};

/** Ticked for removal when the check finds it: songs whose main file cannot play. */
export function removeByDefault(issue: HealthIssue) {
  return ISSUE_INFO[issue.kind].removeByDefault && !issue.sideFile;
}

/** Order the groups are shown in: songs that cannot play first. */
export const ISSUE_ORDER: IssueKind[] = ['missing', 'empty', 'broken-zip', 'cdg-only', 'no-lyrics', 'unknown-name'];

export type HealthIssue<T extends HealthTrack = HealthTrack> = {
  kind: IssueKind;
  track: T;
  detail?: string;
  /** The problem is in the song's CDG or LRC, not its main file: the music itself may be fine. */
  sideFile?: boolean;
};

const BARE_AUDIO = new Set(['mp3', 'm4a', 'wav', 'ogg']);

/** Problems visible from the library alone: instant, no files opened. */
export function quickIssues<T extends HealthTrack>(tracks: T[]): HealthIssue<T>[] {
  const issues: HealthIssue<T>[] = [];
  for (const track of tracks) {
    if (track.extension === 'cdg') issues.push({ kind: 'cdg-only', track });
    else if (BARE_AUDIO.has(track.extension)) issues.push({ kind: 'no-lyrics', track });
    if (/^unknown artist$/i.test(track.artist)) issues.push({ kind: 'unknown-name', track });
  }
  return issues;
}

export type FileAccess = {
  fileSize(uri: string): Promise<number | null>;
  readBytes(uri: string): Promise<Uint8Array>;
};

/**
 * Opens every song's files: finds missing and empty files and zips that will
 * not play. One file at a time, so it never holds more than one zip in memory.
 * Stops early when `shouldStop` returns true.
 */
export async function fileIssues<T extends HealthTrack>(
  tracks: T[],
  io: FileAccess,
  onProgress?: (done: number, total: number) => void,
  shouldStop?: () => boolean
): Promise<HealthIssue<T>[]> {
  const issues: HealthIssue<T>[] = [];
  for (let i = 0; i < tracks.length; i++) {
    if (shouldStop?.()) break;
    const track = tracks[i];
    const paths = [track.source_path, track.cdg_path, track.lrc_path].filter((p): p is string => Boolean(p));
    let found: HealthIssue<T> | null = null;
    for (const path of paths) {
      const size = await io.fileSize(path).catch(() => null);
      const name = path.split(/[\\/]/).pop();
      const sideFile = path !== track.source_path;
      if (size === null) found = { kind: 'missing', track, detail: name, sideFile };
      else if (size === 0) found = { kind: 'empty', track, detail: name, sideFile };
      if (found) break;
    }
    if (!found && track.extension === 'zip') {
      try {
        readZipSong(await io.readBytes(track.source_path));
      } catch (error) {
        found = { kind: 'broken-zip', track, detail: error instanceof Error ? error.message : String(error) };
      }
    }
    if (found) issues.push(found);
    onProgress?.(i + 1, tracks.length);
  }
  return issues;
}

/** Groups issues for display, in ISSUE_ORDER, skipping kinds with none. */
export function groupIssues<T extends HealthTrack>(issues: HealthIssue<T>[]) {
  return ISSUE_ORDER.map((kind) => ({ kind, issues: issues.filter((i) => i.kind === kind) })).filter(
    (g) => g.issues.length > 0
  );
}
