import { getSetting, moveTrackFiles, setSetting } from '../db/database';
import { files as platformFiles } from '../platform/files';
import { fileNameOf } from './renamePlan';
import { OrganizePlanItem } from './organizePlan';

const UNDO_SETTING = 'library.lastOrganize';

export type FolderOps = {
  ensureFolder(folderUri: string, name: string): Promise<string>;
  moveFile(uri: string, folderUri: string): Promise<string>;
  parentFolder(uri: string): string | null;
};

/** One moved song: where each of its files is now, and the folder it came from. */
type UndoEntry = { trackId: string; files: { uri: string; fromFolder: string }[] };

export type OrganizeResult = { moved: number; failed: { name: string; error: string }[] };

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Moves a song's files one by one; if one fails, those already moved go back. */
async function moveSong(fileUris: string[], toFolder: (uri: string) => string, ops: FolderOps) {
  const done: { uri: string; fromFolder: string }[] = [];
  try {
    for (const uri of fileUris) {
      const fromFolder = ops.parentFolder(uri);
      if (!fromFolder) throw new Error('Could not tell which folder this file is in.');
      const moved = await ops.moveFile(uri, toFolder(uri));
      done.push({ uri: moved, fromFolder });
    }
    return done;
  } catch (error) {
    for (const d of done.reverse()) await ops.moveFile(d.uri, d.fromFolder).catch(() => {});
    throw error;
  }
}

/** Keeps the new paths of a song's files in the same slots: main file, CDG, LRC. */
function trackPaths(oldFiles: (string | null)[], moved: string[]) {
  const next = [...moved];
  const [source, cdg, lrc] = oldFiles.map((p) => (p ? next.shift()! : null));
  return { source_path: source!, cdg_path: cdg, lrc_path: lrc };
}

export async function applyOrganize(
  rootUri: string,
  plan: OrganizePlanItem[],
  onProgress?: (done: number, total: number) => void,
  ops: FolderOps = platformFiles
): Promise<OrganizeResult> {
  // Folders made or found this run, so each is looked up once.
  const folderCache = new Map<string, string>();
  const folderFor = async (folders: string[]) => {
    let uri = rootUri;
    for (const name of folders) {
      const key = `${uri}\u0000${name.toLowerCase()}`;
      if (!folderCache.has(key)) folderCache.set(key, await ops.ensureFolder(uri, name));
      uri = folderCache.get(key)!;
    }
    return uri;
  };

  const undo: UndoEntry[] = [];
  const failed: OrganizeResult['failed'] = [];
  for (let i = 0; i < plan.length; i++) {
    const item = plan[i];
    try {
      const target = await folderFor(item.folders);
      const moved = await moveSong(item.files, () => target, ops);
      const source = item.files[0];
      const trackId = moveTrackFiles(
        item.trackId,
        trackPaths([source, item.cdg_path, item.lrc_path], moved.map((m) => m.uri))
      );
      undo.push({ trackId, files: moved });
    } catch (error) {
      failed.push({ name: fileNameOf(item.files[0]), error: message(error) });
    }
    onProgress?.(i + 1, plan.length);
  }
  if (undo.length) setSetting(UNDO_SETTING, JSON.stringify(undo));
  return { moved: undo.length, failed };
}

function readUndo(): UndoEntry[] {
  try {
    return JSON.parse(getSetting(UNDO_SETTING) || '[]');
  } catch {
    return [];
  }
}

export function lastOrganizeCount() {
  return readUndo().length;
}

/** Moves the songs from the last organize back to the folders they came from. */
export async function undoLastOrganize(
  onProgress?: (done: number, total: number) => void,
  ops: FolderOps = platformFiles
): Promise<OrganizeResult> {
  const entries = readUndo();
  const failed: OrganizeResult['failed'] = [];
  const left: UndoEntry[] = [];
  let moved = 0;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    try {
      const back = await moveSong(
        e.files.map((f) => f.uri),
        (uri) => e.files.find((f) => f.uri === uri)!.fromFolder,
        ops
      );
      const uris = back.map((b) => b.uri);
      // The main file is always first; a CDG or LRC follows, told apart by extension.
      const ext = (u: string) => fileNameOf(u).split('.').pop()!.toLowerCase();
      moveTrackFiles(e.trackId, {
        source_path: uris[0],
        cdg_path: uris.slice(1).find((u) => ext(u) === 'cdg') ?? null,
        lrc_path: uris.slice(1).find((u) => ext(u) === 'lrc') ?? null,
      });
      moved++;
    } catch (error) {
      failed.push({ name: fileNameOf(e.files[0].uri), error: message(error) });
      left.push(e);
    }
    onProgress?.(i + 1, entries.length);
  }
  setSetting(UNDO_SETTING, JSON.stringify(left));
  return { moved, failed };
}
