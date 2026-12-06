import { File } from 'expo-file-system';

/** Deletes files from the device. Missing files count as deleted; failures are reported, not thrown. */
export function deleteFilesFromDevice(paths: string[]): { deleted: string[]; failed: { path: string; error: string }[] } {
  const deleted: string[] = [];
  const failed: { path: string; error: string }[] = [];
  for (const path of paths) {
    try {
      const file = new File(path.includes('://') ? path : `file://${path}`);
      if (file.exists) file.delete();
      deleted.push(path);
    } catch (error) {
      failed.push({ path, error: error instanceof Error ? error.message : String(error) });
    }
  }
  return { deleted, failed };
}
