import type { FolderEntry } from '../platform/files.types';

const AUDIO = /\.(mp3|m4a|aac|wav|ogg|flac)$/i;

/** Plain music files in a folder (and one level of subfolders), not karaoke tracks. */
export function fillerTracks(entries: FolderEntry[]): FolderEntry[] {
  return entries.filter((e) => !e.isFolder && AUDIO.test(e.name)).sort((a, b) => a.name.localeCompare(b.name));
}

/** Shuffles without repeating a song until all have played. */
export function shuffled<T>(items: T[], random: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** "Artist - Title.mp3" → "Artist - Title". */
export function trackName(fileName: string) {
  return fileName.replace(/\.[^.]+$/, '').replace(/_/g, ' ');
}

/**
 * The play order for a night: a fresh shuffle each time the list runs out,
 * never starting the new round with the song that just played.
 */
export class FillerQueue<T extends { uri: string }> {
  private order: T[] = [];
  private lastUri: string | null = null;
  constructor(private tracks: T[], private random: () => number = Math.random) {}

  get size() {
    return this.tracks.length;
  }

  next(): T | null {
    if (!this.tracks.length) return null;
    if (!this.order.length) {
      this.order = shuffled(this.tracks, this.random);
      if (this.order.length > 1 && this.order[0].uri === this.lastUri) this.order.push(this.order.shift()!);
    }
    const track = this.order.shift()!;
    this.lastUri = track.uri;
    return track;
  }
}
