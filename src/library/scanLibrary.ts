import { Directory } from 'expo-file-system';
import { countTracks, getSetting, pruneMissingTracks, setSetting } from '../db/database';
import { groupKaraokeFiles } from '../metadata/libraryGrouping';
import { indexLocalLibrary, LocalModelClassifier } from '../metadata/metadataEngine';
import { collectKaraokeFiles, EntryLike, FolderLike, WalkProgress } from './folderWalk';

const FOLDER_SETTING = 'library.folderUri';

export type ScanResult = {
  folderUri: string;
  filesFound: number;
  songsIndexed: number;
  songsRemoved: number;
  totalSongs: number;
  unreadableFolders: number;
};

const isFolder = (entry: EntryLike): entry is FolderLike => entry instanceof Directory;

export function getLibraryFolder(): string | null {
  return getSetting(FOLDER_SETTING);
}

/** Lets the KJ pick their karaoke folder (Android asks for access once). Returns null if cancelled. */
export async function chooseLibraryFolder(): Promise<string | null> {
  try {
    const dir = await Directory.pickDirectoryAsync(getLibraryFolder() ?? undefined);
    setSetting(FOLDER_SETTING, dir.uri);
    return dir.uri;
  } catch {
    return null; // picker cancelled
  }
}

/** Scans the saved folder: indexes every song and drops songs whose files are gone. */
export async function scanLibrary(
  onProgress?: (progress: WalkProgress) => void,
  classifier?: LocalModelClassifier
): Promise<ScanResult> {
  const folderUri = getLibraryFolder();
  if (!folderUri) throw new Error('Choose your karaoke folder first.');
  const root = new Directory(folderUri);
  if (!root.exists) throw new Error('The karaoke folder is missing or the app lost access. Choose it again.');

  const { files, unreadable } = await collectKaraokeFiles(root, isFolder, onProgress);
  const songsIndexed = await indexLocalLibrary(files, classifier);
  const seen = new Set(groupKaraokeFiles(files).map((entry) => entry.primary.path));
  const songsRemoved = pruneMissingTracks(folderUri, seen);

  return {
    folderUri,
    filesFound: files.length,
    songsIndexed,
    songsRemoved,
    totalSongs: countTracks(),
    unreadableFolders: unreadable.length,
  };
}
