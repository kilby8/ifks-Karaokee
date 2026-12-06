import { Directory, File, Paths } from 'expo-file-system';
import { readZipSong } from './zipSong';

export type ExtractedSong = { audioUri: string | null; cdgUri: string | null; lrcUri: string | null; videoUri: string | null };

function cacheKey(zipUri: string) {
  // Small stable hash (FNV-1a) so the same zip reuses its extracted copy.
  let h = 0x811c9dc5;
  for (let i = 0; i < zipUri.length; i += 1) {
    h ^= zipUri.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

/**
 * Extracts a karaoke zip's playable files to the app cache (once) and returns
 * their URIs. The system may clear the cache; it is re-extracted when needed.
 */
export async function extractZipForPlayback(zipUri: string): Promise<ExtractedSong> {
  const dir = new Directory(Paths.cache, 'ikfs-zips', cacheKey(zipUri));
  const marker = new File(dir, 'parts.json');
  if (marker.exists) {
    return JSON.parse(await marker.text()) as ExtractedSong;
  }

  const bytes = await new File(zipUri).bytes();
  const { parts, files } = readZipSong(bytes);
  dir.create({ intermediates: true, idempotent: true });

  const write = (entry: string | null) => {
    if (!entry) return null;
    const target = new File(dir, entry.split('/').pop()!);
    if (target.exists) target.delete();
    target.create();
    target.write(files[entry]);
    return target.uri;
  };
  const result: ExtractedSong = {
    audioUri: write(parts.audio),
    cdgUri: write(parts.cdg),
    lrcUri: write(parts.lrc),
    videoUri: write(parts.video),
  };
  marker.create();
  marker.write(JSON.stringify(result));
  return result;
}
