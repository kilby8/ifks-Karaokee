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
  readText(uri: string): Promise<string>;
  writeBytes(uri: string, data: Uint8Array | string): Promise<void>;
  deleteFile(uri: string): Promise<void>;
  /** A folder in the app's cache, created if needed. */
  cacheFolder(...parts: string[]): Promise<string>;
  /** The URI of `name` inside `folderUri`. */
  child(folderUri: string, name: string): string;
};
