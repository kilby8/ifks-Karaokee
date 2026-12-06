export type CloudSong = { track_id: string; artist: string; title: string; format: string };

type TrackLike = { id: string; artist: string; title: string; extension: string };

/**
 * Local track ids hold the file's path on this device, which must not go
 * online. The cloud uses a short fingerprint of the id instead (64-bit FNV-1a,
 * as 16 hex characters); the app maps it back by fingerprinting its own tracks.
 */
export function cloudTrackId(localId: string): string {
  let h1 = 0x811c9dc5 | 0;
  let h2 = 0x050c5d1f | 0;
  for (let i = 0; i < localId.length; i++) {
    const c = localId.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x01000193) ^ (h1 >>> 15);
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  return hex(h1) + hex(h2);
}

const clip = (text: string, max: number) => (text.length > max ? text.slice(0, max) : text);

/** The song names that go online. Paths and files stay on the device. */
export function toCloudSongs(tracks: TrackLike[]): CloudSong[] {
  const seen = new Set<string>();
  const songs: CloudSong[] = [];
  for (const t of tracks) {
    if (!t.id) continue;
    const id = cloudTrackId(t.id);
    if (seen.has(id)) continue;
    seen.add(id);
    songs.push({
      track_id: id,
      artist: clip(t.artist || 'Unknown', 300),
      title: clip(t.title || t.id, 300),
      format: clip(t.extension || '', 20),
    });
  }
  return songs;
}

/** Splits a list into batches, so a big library uploads in pieces. */
export function batches<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Which online songs are gone from the local library and should be removed. */
export function removedTrackIds(onlineIds: string[], localSongs: CloudSong[]): string[] {
  const local = new Set(localSongs.map((s) => s.track_id));
  return onlineIds.filter((id) => !local.has(id));
}
