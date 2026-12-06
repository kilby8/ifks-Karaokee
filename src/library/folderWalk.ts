import { FileRecord, KARAOKE_EXTENSIONS } from '../metadata/libraryGrouping';

/** Minimal shape of a folder entry, so the walk can be tested without a device. */
export type EntryLike = { name: string; uri: string };
export type FolderLike = EntryLike & { list(): EntryLike[] | Promise<EntryLike[]> };

export type WalkProgress = { foldersScanned: number; filesFound: number; currentFolder: string };

function isKaraokeFile(name: string) {
  const dot = name.lastIndexOf('.');
  return dot > 0 && KARAOKE_EXTENSIONS.includes(name.slice(dot + 1).toLowerCase());
}

/**
 * Walks a folder tree (no recursion limit, no stack overflow on deep trees) and
 * returns every karaoke file. Folders that cannot be read are skipped and
 * reported, so one bad folder does not stop the scan. Hidden folders (".thumbnails")
 * are skipped.
 */
export async function collectKaraokeFiles(
  root: FolderLike,
  isFolder: (entry: EntryLike) => entry is FolderLike,
  onProgress?: (progress: WalkProgress) => void
): Promise<{ files: FileRecord[]; unreadable: string[] }> {
  const files: FileRecord[] = [];
  const unreadable: string[] = [];
  const stack: FolderLike[] = [root];
  let foldersScanned = 0;

  while (stack.length) {
    const folder = stack.pop()!;
    let entries: EntryLike[];
    try {
      entries = await folder.list();
    } catch {
      unreadable.push(folder.uri);
      continue;
    }
    for (const entry of entries) {
      if (isFolder(entry)) {
        if (!entry.name.startsWith('.')) stack.push(entry);
      } else if (isKaraokeFile(entry.name)) {
        files.push({ path: entry.uri, name: entry.name });
      }
    }
    foldersScanned += 1;
    if (onProgress && foldersScanned % 10 === 0) {
      onProgress({ foldersScanned, filesFound: files.length, currentFolder: folder.name });
      // Let the UI repaint during long scans.
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  onProgress?.({ foldersScanned, filesFound: files.length, currentFolder: root.name });
  return { files, unreadable };
}
