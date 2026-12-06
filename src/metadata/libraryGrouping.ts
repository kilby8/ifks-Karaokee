export type FileRecord = {
  path: string;
  name: string;
};

export type KaraokeEntry = {
  /** File that is played: the mp3 of an MP3+G pair, a zip, or a video. */
  primary: FileRecord;
  /** "mp3+g", "zip", "mp4", "mp3+lrc", "mp3", "cdg" ... */
  format: string;
  audioPath: string | null;
  cdgPath: string | null;
  lrcPath: string | null;
  videoPath: string | null;
  zipPath: string | null;
};

export const KARAOKE_EXTENSIONS = ['mp3', 'cdg', 'lrc', 'zip', 'mp4', 'mkv', 'avi', 'webm', 'm4a', 'wav', 'ogg'];
const AUDIO = new Set(['mp3', 'm4a', 'wav', 'ogg']);
const VIDEO = new Set(['mp4', 'mkv', 'avi', 'webm']);

function splitName(path: string) {
  const slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  const dir = path.slice(0, slash + 1);
  const file = path.slice(slash + 1);
  const dot = file.lastIndexOf('.');
  return {
    dir,
    stem: dot > 0 ? file.slice(0, dot) : file,
    ext: dot > 0 ? file.slice(dot + 1).toLowerCase() : '',
  };
}

/**
 * Groups files that belong to one song: "Song.mp3" + "Song.cdg" (MP3+G),
 * or "Song.mp3" + "Song.lrc". Files are matched by folder and name, ignoring case.
 * Non-karaoke files are dropped.
 */
export function groupKaraokeFiles(files: FileRecord[]): KaraokeEntry[] {
  const groups = new Map<string, Map<string, FileRecord>>();
  for (const file of files) {
    const { dir, stem, ext } = splitName(file.path);
    if (!KARAOKE_EXTENSIONS.includes(ext)) continue;
    const key = `${dir}${stem}`.toLowerCase();
    if (!groups.has(key)) groups.set(key, new Map());
    const byExt = groups.get(key)!;
    if (!byExt.has(ext)) byExt.set(ext, file);
  }

  const entries: KaraokeEntry[] = [];
  for (const byExt of groups.values()) {
    const audioExt = [...byExt.keys()].find((ext) => AUDIO.has(ext));
    const videoExt = [...byExt.keys()].find((ext) => VIDEO.has(ext));
    const audio = audioExt ? byExt.get(audioExt)! : null;
    const video = videoExt ? byExt.get(videoExt)! : null;
    const cdg = byExt.get('cdg') || null;
    const lrc = byExt.get('lrc') || null;
    const zip = byExt.get('zip') || null;

    const base = {
      audioPath: audio?.path || null,
      cdgPath: cdg?.path || null,
      lrcPath: lrc?.path || null,
      videoPath: video?.path || null,
      zipPath: zip?.path || null,
    };

    if (audio && cdg) entries.push({ ...base, primary: audio, format: 'mp3+g' });
    else if (video) entries.push({ ...base, primary: video, format: videoExt! });
    else if (zip) entries.push({ ...base, primary: zip, format: 'zip' });
    else if (audio && lrc) entries.push({ ...base, primary: audio, format: `${audioExt}+lrc` });
    else if (audio) entries.push({ ...base, primary: audio, format: audioExt! });
    else if (cdg) entries.push({ ...base, primary: cdg, format: 'cdg' }); // graphics with no audio yet
    // a lone .lrc is not a song
  }
  return entries;
}
