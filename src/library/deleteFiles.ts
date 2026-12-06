import { files } from '../platform/files';

/** Deletes files from the device. Missing files count as deleted; failures are reported, not thrown. */
export async function deleteFilesFromDevice(
  paths: string[]
): Promise<{ deleted: string[]; failed: { path: string; error: string }[] }> {
  const deleted: string[] = [];
  const failed: { path: string; error: string }[] = [];
  for (const path of paths) {
    try {
      await files.deleteFile(path);
      deleted.push(path);
    } catch (error) {
      failed.push({ path, error: error instanceof Error ? error.message : String(error) });
    }
  }
  return { deleted, failed };
}
