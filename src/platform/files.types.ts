/** One entry of a folder listing. `uri` is what the other file functions take. */
export type FolderEntry = { name: string; uri: string; isFolder: boolean };

/**
 * File access the app needs, implemented per platform:
 * `files.ts` on Android (expo-file-system, content:// and file:// URIs) and
 * `files.web.ts` on the Windows desktop app (plain paths through the Electron bridge).
 */
export type PlatformFiles = {
  pickFolder(initial?: string): Promise<string | null>;
  listFolder(uri: string): Promise<FolderEntry[]>;
  exists(uri: string): Promise<boolean>;
  readBytes(uri: string): Promise<Uint8Array>;
  /** Size in bytes, or null if the file is not there. */
  fileSize(uri: string): Promise<number | null>;
  readText(uri: string): Promise<string>;
  writeBytes(uri: string, data: Uint8Array | string): Promise<void>;
  deleteFile(uri: string): Promise<void>;
  /**
   * Replaces the contents of an existing file in place, keeping its name and
   * folder. Used to write tags into song files.
   */
  replaceBytes(uri: string, data: Uint8Array): Promise<void>;
  /**
   * Renames a file inside its own folder and returns its new URI. Fails if a
   * different file already has that name.
   */
  renameFile(uri: string, newName: string): Promise<string>;
  /** The folder `name` inside `folderUri`, created if needed. Returns its URI. */
  ensureFolder(folderUri: string, name: string): Promise<string>;
  /**
   * Moves a file into another folder, keeping its name, and returns its new
   * URI. Fails if that folder already has a file with that name.
   */
  moveFile(uri: string, folderUri: string): Promise<string>;
  /** The folder a file is in, or null if it cannot be worked out. */
  parentFolder(uri: string): string | null;
  /** A folder in the app's cache, created if needed. */
  cacheFolder(...parts: string[]): Promise<string>;
  /** The URI of `name` inside `folderUri`. */
  child(folderUri: string, name: string): string;
};
