import { PlatformFiles } from './files.types';

export type { FolderEntry } from './files.types';

/** Bridge that the Windows desktop app's preload script puts on `window`. */
type DesktopBridge = {
  pickFolder(initial?: string): Promise<string | null>;
  listFolder(path: string): Promise<{ name: string; path: string; isFolder: boolean }[]>;
  exists(path: string): Promise<boolean>;
  readFile(path: string): Promise<Uint8Array>;
  writeFile(path: string, data: Uint8Array | string): Promise<void>;
  deleteFile(path: string): Promise<void>;
  renameFile?(path: string, newName: string): Promise<string>;
  fileSize?(path: string): Promise<number | null>;
  cacheFolder(parts: string[]): Promise<string>;
  join(folder: string, name: string): string;
};

function bridge(): DesktopBridge {
  const b = (globalThis as { ikfsDesktop?: DesktopBridge }).ikfsDesktop;
  if (!b) throw new Error('File access needs the IKFS desktop app.');
  return b;
}

export const files: PlatformFiles = {
  pickFolder: (initial) => bridge().pickFolder(initial),
  async listFolder(path) {
    return (await bridge().listFolder(path)).map((e) => ({ name: e.name, uri: e.path, isFolder: e.isFolder }));
  },
  exists: (path) => bridge().exists(path),
  readBytes: (path) => bridge().readFile(path),
  async fileSize(path) {
    const b = bridge();
    if (b.fileSize) return b.fileSize(path);
    // Older desktop app: read the file to measure it.
    if (!(await b.exists(path))) return null;
    return (await b.readFile(path)).length;
  },
  async readText(path) {
    return new TextDecoder().decode(await bridge().readFile(path));
  },
  writeBytes: (path, data) => bridge().writeFile(path, data),
  deleteFile: (path) => bridge().deleteFile(path),
  async renameFile(path, newName) {
    const b = bridge();
    if (!b.renameFile) throw new Error('Update the IKFS desktop app to rename files.');
    return b.renameFile(path, newName);
  },
  cacheFolder: (...parts) => bridge().cacheFolder(parts),
  child: (folder, name) => bridge().join(folder, name),
};
