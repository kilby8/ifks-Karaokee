/**
 * Writes the KJ's edited tags into the song files themselves, like the
 * original IKFS PC app: ID3 tags in MP3s, including the MP3 inside a karaoke
 * zip. Other formats keep their tags in the IKFS library only.
 */
import { ID3Writer } from 'browser-id3-writer';
import { unzipSync, zipSync } from 'fflate';
import type { TagValues } from '../db/database';
import { findZipSongParts } from './zipSong';

export type FileIO = {
  readBytes(uri: string): Promise<Uint8Array>;
  replaceBytes(uri: string, data: Uint8Array): Promise<void>;
};

/** Which file of a song holds its tags, or null when the format has no tags IKFS can write. */
export function tagTarget(row: { extension: string; source_path: string }): 'mp3' | 'zip' | null {
  const ext = row.source_path.split('.').pop()?.toLowerCase();
  if (ext === 'mp3') return 'mp3';
  if (ext === 'zip') return 'zip';
  return null;
}

/**
 * New MP3 bytes with an ID3v2.3 tag holding these values. Any older ID3v2 tag
 * is replaced. The tag is padded so the file never gets shorter: Android can
 * write over a file from the folder picker but cannot always cut it shorter.
 */
export function tagMp3(mp3: Uint8Array, tags: TagValues): Uint8Array {
  // The writer wants an ArrayBuffer of exactly this file.
  const buffer = mp3.buffer.slice(mp3.byteOffset, mp3.byteOffset + mp3.byteLength) as ArrayBuffer;
  const writer = new ID3Writer(buffer);
  if (tags.artist) writer.setFrame('TPE1', [tags.artist]);
  if (tags.title) writer.setFrame('TIT2', tags.title);
  if (tags.album) writer.setFrame('TALB', tags.album);
  if (/^\d{1,4}$/.test(tags.year)) writer.setFrame('TYER', Number(tags.year));
  if (tags.track_no) writer.setFrame('TRCK', tags.track_no);
  // The original app kept the disc ID in the comment, where other karaoke software looks for it.
  if (tags.disc_id) writer.setFrame('COMM', { description: '', text: tags.disc_id, language: 'eng' });
  let tagged = new Uint8Array(writer.addTag());
  if (tagged.length < mp3.length) {
    // Never let a file shrink: pad the tag so the phone can overwrite it in place.
    (writer as unknown as { padding: number }).padding += mp3.length - tagged.length;
    tagged = new Uint8Array(writer.addTag());
  }
  return tagged;
}

/** New zip bytes with the song's MP3 tagged. Every other file in the zip is kept as it was. */
export function tagZip(zip: Uint8Array, tags: TagValues): Uint8Array {
  const entries = unzipSync(zip);
  const { audio } = findZipSongParts(Object.keys(entries));
  if (!audio || !audio.toLowerCase().endsWith('.mp3')) throw new Error('No MP3 inside this zip.');
  entries[audio] = tagMp3(entries[audio], tags) as (typeof entries)[string];
  return zipSync(entries, { level: 0 }); // MP3 and CDG do not compress; storing is fast and safe
}

/** Writes the tags into one song's file. Returns false when its format cannot hold tags. */
export async function writeTagsToFile(
  row: { extension: string; source_path: string },
  tags: TagValues,
  io: FileIO
): Promise<boolean> {
  const target = tagTarget(row);
  if (!target) return false;
  const bytes = await io.readBytes(row.source_path);
  const tagged = target === 'mp3' ? tagMp3(bytes, tags) : tagZip(bytes, tags);
  await io.replaceBytes(row.source_path, tagged);
  return true;
}
