import { getSetting, moveTrackFiles, setSetting } from '../db/database';
import { files } from '../platform/files';
import { fileNameOf, FileMove, RenamePlanItem } from './renamePlan';

const UNDO_SETTING = 'library.lastRename';

type Renamer = (uri: string, newName: string) => Promise<string>;

/** One renamed song, with what undo needs to put it back. */
type UndoEntry = {
  trackId: string;
  source: { uri: string; oldName: string };
  cdg: { uri: string; oldName: string } | null;
  lrc: { uri: string; oldName: string } | null;
};

export type RenameResult = { renamed: number; failed: { name: string; error: string }[] };

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Renames one song's files. If a later file fails, the earlier ones are put
 * back, so an MP3 and its CDG never end up with different names.
 */
async function renameSong(item: RenamePlanItem, rename: Renamer) {
  const done: { uri: string; oldName: string }[] = [];
  const one = async (move: FileMove | null) => {
    if (!move) return null;
    const uri = await rename(move.from, move.toName);
    const entry = { uri, oldName: fileNameOf(move.from) };
    done.push(entry);
    return entry;
  };
  try {
    const source = (await one(item.moves.source))!;
    const cdg = await one(item.moves.cdg);
    const lrc = await one(item.moves.lrc);
    return { source, cdg, lrc };
  } catch (error) {
    for (const d of done.reverse()) await rename(d.uri, d.oldName).catch(() => {});
    throw error;
  }
}

/** Renames the planned songs' files and moves them in the library. Saves an undo list. */
export async function applyRenames(
  plan: RenamePlanItem[],
  onProgress?: (done: number, total: number) => void,
  rename: Renamer = files.renameFile
): Promise<RenameResult> {
  const undo: UndoEntry[] = [];
  const failed: RenameResult['failed'] = [];
  for (let i = 0; i < plan.length; i++) {
    const item = plan[i];
    try {
      const { source, cdg, lrc } = await renameSong(item, rename);
      const trackId = moveTrackFiles(item.trackId, {
        source_path: source.uri,
        cdg_path: cdg?.uri ?? null,
        lrc_path: lrc?.uri ?? null,
      });
      undo.push({ trackId, source, cdg, lrc });
    } catch (error) {
      failed.push({ name: fileNameOf(item.moves.source.from), error: message(error) });
    }
    onProgress?.(i + 1, plan.length);
  }
  if (undo.length) setSetting(UNDO_SETTING, JSON.stringify(undo));
  return { renamed: undo.length, failed };
}

/** How many songs the last rename changed, if it can still be undone. */
export function lastRenameCount(): number {
  try {
    return (JSON.parse(getSetting(UNDO_SETTING) || '[]') as UndoEntry[]).length;
  } catch {
    return 0;
  }
}

/** Puts back the old names from the last rename. */
export async function undoLastRename(
  onProgress?: (done: number, total: number) => void,
  rename: Renamer = files.renameFile
): Promise<RenameResult> {
  let entries: UndoEntry[] = [];
  try {
    entries = JSON.parse(getSetting(UNDO_SETTING) || '[]');
  } catch {
    entries = [];
  }
  const failed: RenameResult['failed'] = [];
  const left: UndoEntry[] = [];
  let renamed = 0;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const back = (f: { uri: string; oldName: string }): FileMove => ({ from: f.uri, to: '', toName: f.oldName });
    try {
      const { source, cdg, lrc } = await renameSong(
        {
          trackId: e.trackId,
          newStem: '',
          moves: { source: back(e.source), cdg: e.cdg && back(e.cdg), lrc: e.lrc && back(e.lrc) },
        },
        rename
      );
      moveTrackFiles(e.trackId, { source_path: source.uri, cdg_path: cdg?.uri ?? null, lrc_path: lrc?.uri ?? null });
      renamed++;
    } catch (error) {
      failed.push({ name: fileNameOf(e.source.uri), error: message(error) });
      left.push(e);
    }
    onProgress?.(i + 1, entries.length);
  }
  // Songs that could not be put back stay in the list, so undo can be tried again.
  setSetting(UNDO_SETTING, JSON.stringify(left));
  return { renamed, failed };
}
