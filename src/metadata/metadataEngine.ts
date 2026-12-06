import { ParsedFilename, parseKaraokeFilename } from './filenameParser';
import { FileRecord, groupKaraokeFiles } from './libraryGrouping';
import { TrackRow, upsertTracks } from '../db/database';
import { buildSearchText } from '../search/normalize';

export type { FileRecord } from './libraryGrouping';

export type LocalAIClassification = {
  genre?: string;
  mood?: string;
  topHitScore?: number;
  confidence?: number;
};

export type LocalModelClassifier = (entry: ParsedFilename) => Promise<LocalAIClassification>;

const TOP_HIT_THRESHOLD = 0.7;
const BATCH_SIZE = 500;

export function buildTrackRows(
  files: FileRecord[],
  classifications: Map<string, LocalAIClassification> = new Map()
): TrackRow[] {
  return groupKaraokeFiles(files).map((entry) => {
    const parsed = parseKaraokeFilename(entry.primary.name);
    const classification = classifications.get(entry.primary.path) || {};
    return {
      id: `track:${entry.primary.path}`,
      artist: parsed.artist,
      title: parsed.title,
      extension: entry.format,
      source_path: entry.primary.path,
      cdg_path: entry.cdgPath,
      lrc_path: entry.lrcPath,
      disc_id: parsed.discId,
      file_names: [entry.primary.path, entry.cdgPath, entry.lrcPath, entry.videoPath, entry.zipPath, entry.audioPath]
        .filter((path): path is string => Boolean(path))
        .map((path) => path.split(/[\\/]/).pop()!.toLowerCase())
        .filter((name, i, all) => all.indexOf(name) === i)
        .join(' | '),
      search_text: buildSearchText(parsed.artist, parsed.title),
      is_top_hit: (classification.topHitScore || 0) >= TOP_HIT_THRESHOLD ? 1 : 0,
      play_count: 0,
      last_sung_at: null,
      metadata_json: Object.keys(classification).length ? JSON.stringify(classification) : null,
    };
  });
}

/**
 * Indexes a list of files. The classifier is optional; pass one when an
 * on-device model is available. Rows are written in batched transactions.
 */
export async function indexLocalLibrary(
  files: FileRecord[],
  classifyWithOnDeviceModel?: LocalModelClassifier
): Promise<number> {
  const classifications = new Map<string, LocalAIClassification>();
  if (classifyWithOnDeviceModel) {
    for (const entry of groupKaraokeFiles(files)) {
      try {
        classifications.set(entry.primary.path, await classifyWithOnDeviceModel(parseKaraokeFilename(entry.primary.name)));
      } catch {
        // A failed classification should not stop indexing the song.
      }
    }
  }

  const rows = buildTrackRows(files, classifications);
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    upsertTracks(rows.slice(i, i + BATCH_SIZE));
  }
  return rows.length;
}
