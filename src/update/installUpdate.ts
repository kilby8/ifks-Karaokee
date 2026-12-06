import { Directory, File, Paths } from 'expo-file-system';
import { getContentUriAsync } from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { AvailableUpdate } from './appUpdate';

const FLAG_GRANT_READ_URI_PERMISSION = 1;
const APK_MIME = 'application/vnd.android.package-archive';

/** Downloads the update's APK into the app cache (once) and returns the file. */
export async function downloadUpdate(update: AvailableUpdate): Promise<File> {
  const dir = new Directory(Paths.cache, 'ikfs-updates');
  dir.create({ intermediates: true, idempotent: true });
  const target = new File(dir, `IKFS-Karaoke-build-${update.build}.apk`);
  if (target.exists && target.size > 0) return target;
  // Clear older downloads so the cache doesn't fill with 40 MB APKs.
  for (const entry of dir.list()) if (entry instanceof File) entry.delete();
  return File.downloadFileAsync(update.apkUrl, target);
}

/**
 * Opens Android's installer for a downloaded APK. Android always asks the user
 * to confirm, and the first time it asks to allow installs from this app.
 */
export async function openInstaller(apk: File) {
  const contentUri = await getContentUriAsync(apk.uri);
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: contentUri,
    type: APK_MIME,
    flags: FLAG_GRANT_READ_URI_PERMISSION,
  });
}
