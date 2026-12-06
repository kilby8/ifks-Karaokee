import { files as platformFiles } from '../platform/files';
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
  const dir = await platformFiles.cacheFolder('ikfs-zips', cacheKey(zipUri));
  const marker = platformFiles.child(dir, 'parts.json');
  if (await platformFiles.exists(marker)) {
    return JSON.parse(await platformFiles.readText(marker)) as ExtractedSong;
  }

  const { parts, files } = readZipSong(await platformFiles.readBytes(zipUri));
  const write = async (entry: string | null) => {
    if (!entry) return null;
    const target = platformFiles.child(dir, entry.split('/').pop()!);
    await platformFiles.writeBytes(target, files[entry]);
    return target;
  };
  const result: ExtractedSong = {
    audioUri: await write(parts.audio),
    cdgUri: await write(parts.cdg),
    lrcUri: await write(parts.lrc),
    videoUri: await write(parts.video),
  };
  await platformFiles.writeBytes(marker, JSON.stringify(result));
  return result;
}
