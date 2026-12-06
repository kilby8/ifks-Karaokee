import { countTracks, getSetting, pruneMissingTracks, setSetting } from '../db/database';
import { groupKaraokeFiles } from '../metadata/libraryGrouping';
import { indexLocalLibrary, LocalModelClassifier } from '../metadata/metadataEngine';
import { files as platformFiles } from '../platform/files';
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

type Entry = EntryLike & { isFolder: boolean };
const isFolder = (entry: EntryLike): entry is FolderLike => (entry as Entry).isFolder;

/** A folder the walk can list, on any platform. */
function folderAt(uri: string, name: string): FolderLike & Entry {
  return {
    uri,
    name,
    isFolder: true,
    list: async () =>
      (await platformFiles.listFolder(uri)).map((e) => (e.isFolder ? folderAt(e.uri, e.name) : { ...e })),
  };
}

export function getLibraryFolder(): string | null {
  return getSetting(FOLDER_SETTING);
}

/** Lets the KJ pick their karaoke folder (Android asks for access once). Returns null if cancelled. */
export async function chooseLibraryFolder(): Promise<string | null> {
  const uri = await platformFiles.pickFolder(getLibraryFolder() ?? undefined);
  if (uri) setSetting(FOLDER_SETTING, uri);
  return uri;
}

/** Scans the saved folder: indexes every song and drops songs whose files are gone. */
export async function scanLibrary(
  onProgress?: (progress: WalkProgress) => void,
  classifier?: LocalModelClassifier
): Promise<ScanResult> {
  const folderUri = getLibraryFolder();
  if (!folderUri) throw new Error('Choose your karaoke folder first.');
  if (!(await platformFiles.exists(folderUri))) {
    throw new Error('The karaoke folder is missing or the app lost access. Choose it again.');
  }
  const root = folderAt(folderUri, folderUri.split(/[\\/]/).filter(Boolean).pop() ?? folderUri);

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
