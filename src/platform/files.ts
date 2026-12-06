import { Directory, File, Paths } from 'expo-file-system';
import { FolderEntry, PlatformFiles } from './files.types';

export type { FolderEntry } from './files.types';

const asUri = (path: string) => (path.includes('://') ? path : `file://${path}`);

export const files: PlatformFiles = {
  async pickFolder(initial) {
    try {
      return (await Directory.pickDirectoryAsync(initial)).uri;
    } catch {
      return null; // picker cancelled
    }
  },
  async listFolder(uri) {
    return new Directory(uri).list().map(
      (entry): FolderEntry => ({ name: entry.name, uri: entry.uri, isFolder: entry instanceof Directory })
    );
  },
  async exists(uri) {
    try {
      return new Directory(uri).exists || new File(asUri(uri)).exists;
    } catch {
      return false;
    }
  },
  readBytes: (uri) => new File(asUri(uri)).bytes(),
  readText: (uri) => new File(asUri(uri)).text(),
  async writeBytes(uri, data) {
    const file = new File(asUri(uri));
    if (file.exists) file.delete();
    file.create();
    file.write(data);
  },
  async deleteFile(uri) {
    const file = new File(asUri(uri));
    if (file.exists) file.delete();
  },
  async cacheFolder(...parts) {
    const dir = new Directory(Paths.cache, ...parts);
    dir.create({ intermediates: true, idempotent: true });
    return dir.uri;
  },
  child: (folderUri, name) => new File(new Directory(folderUri), name).uri,
};
