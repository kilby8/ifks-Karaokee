import { unzipSync } from 'fflate';

const AUDIO = ['mp3', 'm4a', 'wav', 'ogg'];
const VIDEO = ['mp4', 'mkv', 'avi', 'webm'];

export type ZipSongParts = {
  audio: string | null;
  cdg: string | null;
  lrc: string | null;
  video: string | null;
};

const ext = (name: string) => {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
};

/**
 * Picks which entries of a karaoke zip to play. Most zips hold one
 * "Song.mp3" + "Song.cdg"; when there are several, an audio file and a CDG with
 * the same name are preferred. Folders and macOS junk ("__MACOSX/", "._x") are ignored.
 */
export function findZipSongParts(entryNames: string[]): ZipSongParts {
  const names = entryNames.filter((n) => !n.endsWith('/') && !n.startsWith('__MACOSX/') && !n.split('/').pop()!.startsWith('._'));
  const stem = (n: string) => n.slice(0, n.lastIndexOf('.')).toLowerCase();
  const audios = names.filter((n) => AUDIO.includes(ext(n)));
  const cdgs = names.filter((n) => ext(n) === 'cdg');
  const lrcs = names.filter((n) => ext(n) === 'lrc');

  let audio = audios[0] || null;
  let cdg = cdgs[0] || null;
  const paired = audios.find((a) => cdgs.some((c) => stem(c) === stem(a)));
  if (paired) {
    audio = paired;
    cdg = cdgs.find((c) => stem(c) === stem(paired))!;
  }
  const lrc = (audio && lrcs.find((l) => stem(l) === stem(audio!))) || lrcs[0] || null;
  return { audio, cdg, lrc, video: names.find((n) => VIDEO.includes(ext(n))) || null };
}

export type ZipSongData = { parts: ZipSongParts; files: Record<string, Uint8Array> };

/** Unzips only the entries needed to play the song. Throws if the zip has nothing playable. */
export function readZipSong(zipBytes: Uint8Array): ZipSongData {
  const names: string[] = [];
  unzipSync(zipBytes, {
    filter: (file) => {
      names.push(file.name);
      return false; // first pass: list names only
    },
  });
  const parts = findZipSongParts(names);
  if (!parts.audio && !parts.video) throw new Error('This zip has no audio or video file to play.');
  const wanted = new Set(Object.values(parts).filter((n): n is string => Boolean(n)));
  const files = unzipSync(zipBytes, { filter: (file) => wanted.has(file.name) });
  return { parts, files };
}
