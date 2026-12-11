import { Directory, File, Paths } from 'expo-file-system';
import { FolderEntry, PlatformFiles } from './files.types';

export type { FolderEntry } from './files.types';

const asUri = (path: string) => (path.includes('://') ? path : `file://${path}`);

/** Android cannot rename a file picked through the folder picker in place, so it is copied. Big videos are left alone. */
const MAX_SAF_COPY_BYTES = 200 * 1024 * 1024;

/**
 * The folder holding a file picked through Android's folder picker:
 * content://<provider>/tree/<tree>/document/<folder>%2F<file> -> .../document/<folder>.
 */
export function safParentUri(uri: string): string | null {
  const match = uri.match(/^(content:\/\/[^/]+\/tree\/[^/]+\/document\/)(.+)$/);
  if (!match) return null;
  const doc = match[2];
  const cut = doc.toUpperCase().lastIndexOf('%2F');
  if (cut < 0) return null;
  return match[1] + doc.slice(0, cut);
}

async function renameSafFile(uri: string, newName: string): Promise<string> {
  const parentUri = safParentUri(uri);
  if (!parentUri) throw new Error('Android did not say which folder this file is in.');
  const source = new File(uri);
  if (source.name === newName) return uri;
  if (source.size > MAX_SAF_COPY_BYTES) throw new Error('Too big to rename on the phone. Rename it in the PC app.');
  const folder = new Directory(parentUri);
  const clash = folder.list().find((e) => e.name === newName);
  if (clash) throw new Error(`A file named "${newName}" is already there.`);
  const bytes = await source.bytes();
  const copy = folder.createFile(newName, 'application/octet-stream');
  try {
    if (copy.name !== newName) throw new Error(`Android named the copy "${copy.name}".`);
    copy.write(bytes);
    if (copy.size !== bytes.length) throw new Error('The renamed copy came out the wrong size.');
  } catch (error) {
    copy.delete();
    throw error;
  }
  source.delete();
  return copy.uri;
}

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
  async fileSize(uri) {
    try {
      const file = new File(asUri(uri));
      return file.exists ? file.size : null;
    } catch {
      return null;
    }
  },
  readText: (uri) => new File(asUri(uri)).text(),
  async writeBytes(uri, data) {
    const file = new File(asUri(uri));
    if (file.exists) file.delete();
    file.create();
    file.write(data);
  },
  async replaceBytes(uri, data) {
    const file = new File(asUri(uri));
    if (!file.exists) throw new Error('The file is not there any more.');
    // Written over in place: deleting first would lose the song if Android
    // then refused to create it again (files from the folder picker). Android
    // may not cut such a file shorter, so a shorter write is refused.
    if (uri.startsWith('content://') && file.size > data.length) {
      throw new Error('This file would get shorter, which the phone cannot do safely. Write its tags in the PC app.');
    }
    file.write(data);
    if (file.size !== data.length) throw new Error('The file came out the wrong size.');
  },
  async deleteFile(uri) {
    const file = new File(asUri(uri));
    if (file.exists) file.delete();
  },
  async renameFile(uri, newName) {
    if (!newName || /[\\/]/.test(newName)) throw new Error(`Not a valid file name: ${newName}`);
    if (!uri.startsWith('content://')) {
      const file = new File(asUri(uri));
      if (file.name === newName) return file.uri;
      const target = new File(file.parentDirectory, newName);
      if (target.exists && target.name.toLowerCase() !== file.name.toLowerCase()) {
        throw new Error(`A file named "${newName}" is already there.`);
      }
      file.rename(newName);
      return file.uri;
    }
    return renameSafFile(uri, newName);
  },
  async ensureFolder(folderUri, name) {
    if (!name || /[\\/]/.test(name)) throw new Error(`Not a valid folder name: ${name}`);
    const folder = new Directory(folderUri);
    const existing = folder.list().find((e) => e instanceof Directory && e.name === name);
    if (existing) return existing.uri;
    return folder.createDirectory(name).uri;
  },
  async moveFile(uri, folderUri) {
    const file = new File(asUri(uri));
    const folder = new Directory(folderUri);
    if (folder.list().some((e) => e.name === file.name)) {
      throw new Error(`"${file.name}" is already in that folder.`);
    }
    await file.move(folder);
    return file.uri;
  },
  parentFolder(uri) {
    if (uri.startsWith('content://')) return safParentUri(uri);
    const cut = uri.lastIndexOf('/');
    return cut > 0 ? uri.slice(0, cut) : null;
  },
  async cacheFolder(...parts) {
    const dir = new Directory(Paths.cache, ...parts);
    dir.create({ intermediates: true, idempotent: true });
    return dir.uri;
  },
  child: (folderUri, name) => new File(new Directory(folderUri), name).uri,
};
