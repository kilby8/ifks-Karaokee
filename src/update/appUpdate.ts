/**
 * In-app updates: every merge to main builds an APK on GitHub and publishes it
 * as a release tagged "build-<number>". The app knows its own build number
 * (baked in at build time) and offers the newer APK when there is one.
 */

export const RELEASES_URL = 'https://api.github.com/repos/kilby8/ifks-Karaokee/releases/latest';

/** This app's build number, or 0 for builds made outside GitHub (dev, PC builds). */
export const CURRENT_BUILD = Number(process.env.EXPO_PUBLIC_BUILD_NUMBER || 0) || 0;

export type AvailableUpdate = { build: number; apkUrl: string; notes: string };

type Release = {
  tag_name?: string;
  body?: string | null;
  assets?: { name?: string; browser_download_url?: string }[];
};

/** Returns the update in a GitHub release if it is newer than `currentBuild`. */
export function pickUpdate(release: Release, currentBuild: number): AvailableUpdate | null {
  const match = /^build-(\d+)$/.exec(release.tag_name ?? '');
  if (!match) return null;
  const build = Number(match[1]);
  const apk = release.assets?.find((a) => a.name?.toLowerCase().endsWith('.apk') && a.browser_download_url);
  if (!apk || build <= currentBuild) return null;
  return { build, apkUrl: apk.browser_download_url!, notes: (release.body ?? '').trim() };
}

/** Asks GitHub for the latest build. Never throws: no network means no update. */
export async function checkForUpdate(fetchFn: typeof fetch = fetch): Promise<AvailableUpdate | null> {
  try {
    const res = await fetchFn(RELEASES_URL, { headers: { Accept: 'application/vnd.github+json' } });
    if (!res.ok) return null;
    return pickUpdate(await res.json(), CURRENT_BUILD);
  } catch {
    return null;
  }
}
