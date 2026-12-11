import { getSetting, saveTags, setSetting, TagRow, TagValues } from '../db/database';
import { files as platformFiles } from '../platform/files';
import { buildSearchText } from '../search/normalize';
import { fileNameOfRow, tagsOf } from './tagEditing';
import { FileIO, writeTagsToFile } from './tagWriter';

const UNDO_SETTING = 'library.lastTagEdit';
export const WRITE_FILES_SETTING = 'library.writeTagsToFiles';

export type TagChange = { id: string; tags: TagValues };
export type TagSaveResult = {
  saved: number;
  written: number;
  /** Songs whose format keeps its tags in IKFS only (MP4, CDG-only, video). */
  libraryOnly: number;
  failed: { name: string; error: string }[];
};

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const same = (a: TagValues, b: TagValues) => (Object.keys(a) as (keyof TagValues)[]).every((k) => a[k] === b[k]);

export function writeFilesByDefault() {
  return getSetting(WRITE_FILES_SETTING) !== '0';
}

export function setWriteFilesByDefault(on: boolean) {
  setSetting(WRITE_FILES_SETTING, on ? '1' : '0');
}

/**
 * Saves new tags in the library and, when asked, writes them into each song's
 * file too. Songs whose tags did not change are left alone. What the songs
 * held before is kept, so the edit can be undone.
 */
export async function saveTagChanges(
  rows: TagRow[],
  changes: TagChange[],
  writeFiles: boolean,
  io: FileIO = platformFiles,
  remember = true
): Promise<TagSaveResult> {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const real = changes.filter((c) => byId.has(c.id) && !same(tagsOf(byId.get(c.id)!), c.tags));
  const result: TagSaveResult = { saved: 0, written: 0, libraryOnly: 0, failed: [] };
  if (!real.length) return result;

  if (remember) {
    const before = real.map((c) => ({ id: c.id, tags: tagsOf(byId.get(c.id)!) }));
    setSetting(UNDO_SETTING, JSON.stringify({ at: Date.now(), writeFiles, before }));
  }
  saveTags(real, buildSearchText);
  result.saved = real.length;

  if (writeFiles) {
    for (const change of real) {
      const row = byId.get(change.id)!;
      try {
        if (await writeTagsToFile(row, change.tags, io)) result.written += 1;
        else result.libraryOnly += 1;
      } catch (error) {
        result.failed.push({ name: fileNameOfRow(row), error: message(error) });
      }
    }
  }
  return result;
}

export function lastTagEdit(): { at: number; count: number } | null {
  const raw = getSetting(UNDO_SETTING);
  if (!raw) return null;
  try {
    const log = JSON.parse(raw) as { at: number; before: TagChange[] };
    return log.before.length ? { at: log.at, count: log.before.length } : null;
  } catch {
    return null;
  }
}

/** Puts back the tags from before the last edit, in the library and in the files it wrote. */
export async function undoLastTagEdit(rows: TagRow[], io: FileIO = platformFiles): Promise<TagSaveResult | null> {
  const raw = getSetting(UNDO_SETTING);
  if (!raw) return null;
  const log = JSON.parse(raw) as { writeFiles: boolean; before: TagChange[] };
  const result = await saveTagChanges(rows, log.before, log.writeFiles, io, false);
  setSetting(UNDO_SETTING, '');
  return result;
}

/** One line for the KJ about what a save did. */
export function describeTagSave(r: TagSaveResult, verb = 'Saved') {
  if (!r.saved) return 'Nothing changed.';
  const songs = (n: number) => `${n} song${n === 1 ? '' : 's'}`;
  let text = `${verb} tags for ${songs(r.saved)}.`;
  if (r.written) text += ` Wrote them into ${r.written} file${r.written === 1 ? '' : 's'}.`;
  if (r.libraryOnly) text += ` ${songs(r.libraryOnly)} can only keep tags in IKFS (not MP3 or zip).`;
  if (r.failed.length) {
    text += ` ${r.failed.length} file${r.failed.length === 1 ? '' : 's'} could not be written: `;
    text += r.failed.slice(0, 3).map((f) => `${f.name} (${f.error})`).join('; ');
    if (r.failed.length > 3) text += ` and ${r.failed.length - 3} more`;
    text += '. Their tags are still saved in IKFS.';
  }
  return text;
}
