import { extractZipForPlayback } from '../library/zipExtract';

export type PlayableTrack = {
  extension: string;
  source_path: string;
  cdg_path: string | null;
  lrc_path: string | null;
};

export type SongFiles = { audioUri: string; cdgUri: string | null; lrcUri: string | null };

/** Works out which files to play for a library track, unzipping MP3+G zips first. */
export async function resolveSongFiles(track: PlayableTrack): Promise<SongFiles> {
  if (track.extension === 'zip') {
    const extracted = await extractZipForPlayback(track.source_path);
    if (!extracted.audioUri) throw new Error('Video karaoke inside zips is not supported yet.');
    return { audioUri: extracted.audioUri, cdgUri: extracted.cdgUri, lrcUri: extracted.lrcUri };
  }
  if (/^(mp4|mkv|avi|webm)$/.test(track.extension)) {
    throw new Error('Video karaoke playback is coming in a later update.');
  }
  if (track.extension === 'cdg') {
    throw new Error('This song has CDG graphics but no matching audio file.');
  }
  return { audioUri: track.source_path, cdgUri: track.cdg_path, lrcUri: track.lrc_path };
}
