import * as SQLite from 'expo-sqlite';

export type TrackRow = {
  id: string;
  artist: string;
  title: string;
  /** Song format: "mp3+g", "zip", "mp4", "mp3+lrc" ... */
  extension: string;
  source_path: string;
  cdg_path: string | null;
  lrc_path: string | null;
  disc_id: string | null;
  /** Original file names (lowercase), so library cleanup can find tags like "instrumental". */
  file_names: string;
  search_text: string;
  is_top_hit: number;
  play_count: number;
  last_sung_at: number | null;
  metadata_json: string | null;
};

const SCHEMA = `
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  CREATE TABLE IF NOT EXISTS tracks (
    id TEXT PRIMARY KEY,
    artist TEXT NOT NULL,
    title TEXT NOT NULL,
    extension TEXT NOT NULL,
    source_path TEXT NOT NULL UNIQUE,
    cdg_path TEXT,
    lrc_path TEXT,
    disc_id TEXT,
    file_names TEXT NOT NULL DEFAULT '',
    search_text TEXT NOT NULL,
    is_top_hit INTEGER NOT NULL DEFAULT 0,
    play_count INTEGER NOT NULL DEFAULT 0,
    last_sung_at INTEGER,
    metadata_json TEXT
  );
  CREATE TABLE IF NOT EXISTS recent_singers (
    singer_name TEXT PRIMARY KEY,
    last_sung_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS performances (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    singer_name TEXT,
    sung_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS singer_song_prefs (
    singer_key TEXT NOT NULL,
    track_id TEXT NOT NULL,
    key_shift INTEGER NOT NULL DEFAULT 0,
    tempo REAL NOT NULL DEFAULT 1,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (singer_key, track_id)
  );
  CREATE INDEX IF NOT EXISTS idx_tracks_top_hit ON tracks(is_top_hit);
  CREATE INDEX IF NOT EXISTS idx_tracks_last_sung ON tracks(last_sung_at DESC);
  CREATE INDEX IF NOT EXISTS idx_tracks_artist_title ON tracks(artist, title);
  CREATE INDEX IF NOT EXISTS idx_performances_singer ON performances(singer_name, sung_at DESC);
`;

let database: SQLite.SQLiteDatabase | null = null;

/** Columns added after the first release, so older libraries get them on open. */
const ADDED_TRACK_COLUMNS: [string, string][] = [
  ['album', "TEXT NOT NULL DEFAULT ''"],
  ['year', "TEXT NOT NULL DEFAULT ''"],
  ['track_no', "TEXT NOT NULL DEFAULT ''"],
  // 1 once the KJ edited the tags: a rescan then keeps their artist, title and disc ID.
  ['tags_edited', 'INTEGER NOT NULL DEFAULT 0'],
];

function addColumnsSql(existing: string[]) {
  return ADDED_TRACK_COLUMNS.filter(([name]) => !existing.includes(name))
    .map(([name, type]) => `ALTER TABLE tracks ADD COLUMN ${name} ${type};`)
    .join('\n');
}

/** Opens the database and creates the tables the first time it is used. */
export function getDb(): SQLite.SQLiteDatabase {
  if (!database) {
    database = SQLite.openDatabaseSync('ikfs.db');
    database.execSync(SCHEMA);
    const cols = database.getAllSync<{ name: string }>('PRAGMA table_info(tracks)').map((c) => c.name);
    const sql = addColumnsSql(cols);
    if (sql) database.execSync(sql);
  }
  return database;
}

export function initDatabase() {
  getDb();
}

/**
 * Opens the database before the first screen. On Android this is instant; on
 * Windows (web build) SQLite runs in a worker that must finish loading before
 * the synchronous calls the app uses can work.
 */
export async function prepareDatabase(): Promise<void> {
  if (database) return;
  const db = await SQLite.openDatabaseAsync('ikfs.db');
  await db.execAsync(SCHEMA);
  const cols = (await db.getAllAsync<{ name: string }>('PRAGMA table_info(tracks)')).map((c) => c.name);
  const sql = addColumnsSql(cols);
  if (sql) await db.execAsync(sql);
  database = db;
}

const UPSERT_SQL = `INSERT INTO tracks (id, artist, title, extension, source_path, cdg_path, lrc_path, disc_id, file_names, search_text, is_top_hit, play_count, last_sung_at, metadata_json)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(source_path) DO UPDATE SET
    artist=CASE WHEN tracks.tags_edited = 1 THEN tracks.artist ELSE excluded.artist END,
    title=CASE WHEN tracks.tags_edited = 1 THEN tracks.title ELSE excluded.title END,
    extension=excluded.extension,
    cdg_path=excluded.cdg_path,
    lrc_path=excluded.lrc_path,
    disc_id=CASE WHEN tracks.tags_edited = 1 THEN tracks.disc_id ELSE excluded.disc_id END,
    file_names=excluded.file_names,
    search_text=CASE WHEN tracks.tags_edited = 1 THEN tracks.search_text ELSE excluded.search_text END,
    is_top_hit=excluded.is_top_hit,
    metadata_json=COALESCE(excluded.metadata_json, tracks.metadata_json)`;

function trackParams(track: TrackRow) {
  return [
    track.id,
    track.artist,
    track.title,
    track.extension,
    track.source_path,
    track.cdg_path,
    track.lrc_path,
    track.disc_id,
    track.file_names,
    track.search_text,
    track.is_top_hit,
    track.play_count,
    track.last_sung_at,
    track.metadata_json,
  ];
}

/** Writes many tracks in one transaction; play counts and history are kept. */
export function upsertTracks(tracks: TrackRow[]) {
  const db = getDb();
  db.withTransactionSync(() => {
    const statement = db.prepareSync(UPSERT_SQL);
    try {
      for (const track of tracks) statement.executeSync(trackParams(track));
    } finally {
      statement.finalizeSync();
    }
  });
}

export function upsertTrack(track: TrackRow) {
  upsertTracks([track]);
}

/** Call when a song is performed, so search can favour it and the singer's history. */
export function markTrackSung(trackId: string, singerName?: string, sungAt = Date.now()) {
  const db = getDb();
  db.withTransactionSync(() => {
    db.runSync('UPDATE tracks SET play_count = play_count + 1, last_sung_at = ? WHERE id = ?', [sungAt, trackId]);
    db.runSync('INSERT INTO performances (track_id, singer_name, sung_at) VALUES (?, ?, ?)', [
      trackId,
      singerName?.trim() || null,
      sungAt,
    ]);
    if (singerName?.trim()) {
      db.runSync(
        `INSERT INTO recent_singers (singer_name, last_sung_at) VALUES (?, ?)
         ON CONFLICT(singer_name) DO UPDATE SET last_sung_at = excluded.last_sung_at`,
        [singerName.trim(), sungAt]
      );
    }
  });
}

/** All remembered key/tempo settings, keyed like `preferenceKey()` in show/rotation. */
export function loadKeyPreferences(): Record<string, { keyShift: number; tempo: number }> {
  const rows = getDb().getAllSync<{ singer_key: string; track_id: string; key_shift: number; tempo: number }>(
    'SELECT singer_key, track_id, key_shift, tempo FROM singer_song_prefs',
    []
  );
  const prefs: Record<string, { keyShift: number; tempo: number }> = {};
  for (const row of rows) prefs[`${row.singer_key}|${row.track_id}`] = { keyShift: row.key_shift, tempo: row.tempo };
  return prefs;
}

export function saveKeyPreference(singerKey: string, trackId: string, keyShift: number, tempo: number) {
  getDb().runSync(
    `INSERT INTO singer_song_prefs (singer_key, track_id, key_shift, tempo, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(singer_key, track_id) DO UPDATE SET key_shift = excluded.key_shift, tempo = excluded.tempo, updated_at = excluded.updated_at`,
    [singerKey, trackId, keyShift, tempo, Date.now()]
  );
}

export type LibraryTrack = Pick<TrackRow, 'id' | 'artist' | 'title' | 'extension' | 'source_path' | 'cdg_path' | 'lrc_path'>;

/** Every track whose file names, artist or title contain all the words of `filter`. */
export function findLibraryTracks(filter: { where: string; params: string[] }): LibraryTrack[] {
  return getDb().getAllSync<LibraryTrack>(
    `SELECT id, artist, title, extension, source_path, cdg_path, lrc_path
     FROM tracks
     WHERE ${filter.where}
     ORDER BY artist COLLATE NOCASE, title COLLATE NOCASE`,
    filter.params
  );
}

/**
 * Removes tracks (and their play history) from the library. Returns every file
 * path that belonged to them, so the caller can also delete the files.
 */
export function deleteTracks(ids: string[]): string[] {
  if (!ids.length) return [];
  const db = getDb();
  const paths: string[] = [];
  db.withTransactionSync(() => {
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      const marks = chunk.map(() => '?').join(', ');
      const rows = db.getAllSync<{ source_path: string; cdg_path: string | null; lrc_path: string | null }>(
        `SELECT source_path, cdg_path, lrc_path FROM tracks WHERE id IN (${marks})`,
        chunk
      );
      for (const row of rows) {
        for (const path of [row.source_path, row.cdg_path, row.lrc_path]) if (path) paths.push(path);
      }
      db.runSync(`DELETE FROM performances WHERE track_id IN (${marks})`, chunk);
      db.runSync(`DELETE FROM singer_song_prefs WHERE track_id IN (${marks})`, chunk);
      db.runSync(`DELETE FROM tracks WHERE id IN (${marks})`, chunk);
    }
  });
  return Array.from(new Set(paths));
}

export function getSetting(key: string): string | null {
  const row = getDb().getFirstSync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
  return row?.value ?? null;
}

export function setSetting(key: string, value: string) {
  getDb().runSync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value]
  );
}

/**
 * After a rescan: removes tracks under `folderUri` whose main file was not seen,
 * i.e. files deleted or moved outside the app. Returns how many were removed.
 */
export function pruneMissingTracks(folderUri: string, seenSourcePaths: Set<string>): number {
  const rows = getDb().getAllSync<{ id: string; source_path: string }>(
    'SELECT id, source_path FROM tracks WHERE substr(source_path, 1, length(?)) = ?',
    [folderUri, folderUri]
  );
  const missing = rows.filter((r) => !seenSourcePaths.has(r.source_path)).map((r) => r.id);
  deleteTracks(missing);
  return missing.length;
}

export function countTracks(): number {
  return getDb().getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM tracks', [])?.n ?? 0;
}

export function getTrackById(id: string): TrackRow | null {
  return getDb().getFirstSync<TrackRow>('SELECT * FROM tracks WHERE id = ?', [id]) ?? null;
}

/** Artist, title and format of every track: what the online catalog needs. */
export function allTracksForCloud(): { id: string; artist: string; title: string; extension: string }[] {
  return getDb().getAllSync('SELECT id, artist, title, extension FROM tracks');
}

/** What the duplicate finder needs for every track. */
export function allTracksForDuplicates(): {
  id: string;
  artist: string;
  title: string;
  extension: string;
  source_path: string;
  disc_id: string | null;
  play_count: number;
}[] {
  return getDb().getAllSync('SELECT id, artist, title, extension, source_path, disc_id, play_count FROM tracks');
}

/** What the rename tool needs for every track. */
export function allTracksForRename(): Pick<
  TrackRow,
  'id' | 'artist' | 'title' | 'extension' | 'source_path' | 'cdg_path' | 'lrc_path' | 'disc_id'
>[] {
  return getDb().getAllSync(
    'SELECT id, artist, title, extension, source_path, cdg_path, lrc_path, disc_id FROM tracks ORDER BY artist COLLATE NOCASE, title COLLATE NOCASE'
  );
}

/**
 * After a song's files were renamed: moves the track to its new paths and new
 * id (ids are built from the main file's path), keeping its play history and
 * every singer's key and tempo for it.
 */
export function moveTrackFiles(
  oldId: string,
  paths: { source_path: string; cdg_path: string | null; lrc_path: string | null }
): string {
  const db = getDb();
  const newId = `track:${paths.source_path}`;
  const names = [paths.source_path, paths.cdg_path, paths.lrc_path]
    .filter((p): p is string => Boolean(p))
    .map((p) => p.split(/[\\/]/).pop()!.toLowerCase())
    .join(' | ');
  db.withTransactionSync(() => {
    if (newId === oldId) {
      db.runSync('UPDATE tracks SET source_path = ?, cdg_path = ?, lrc_path = ?, file_names = ? WHERE id = ?', [
        paths.source_path, paths.cdg_path, paths.lrc_path, names, oldId,
      ]);
      return;
    }
    // A stale row left at the new path (an old scan) would block the move.
    db.runSync('DELETE FROM tracks WHERE id = ? OR source_path = ?', [newId, paths.source_path]);
    db.runSync(
      `INSERT INTO tracks (id, artist, title, extension, source_path, cdg_path, lrc_path, disc_id, file_names, search_text, is_top_hit, play_count, last_sung_at, metadata_json, album, year, track_no, tags_edited)
       SELECT ?, artist, title, extension, ?, ?, ?, disc_id, ?, search_text, is_top_hit, play_count, last_sung_at, metadata_json, album, year, track_no, tags_edited
       FROM tracks WHERE id = ?`,
      [newId, paths.source_path, paths.cdg_path, paths.lrc_path, names, oldId]
    );
    db.runSync('UPDATE performances SET track_id = ? WHERE track_id = ?', [newId, oldId]);
    db.runSync('UPDATE OR REPLACE singer_song_prefs SET track_id = ? WHERE track_id = ?', [newId, oldId]);
    db.runSync('DELETE FROM tracks WHERE id = ?', [oldId]);
  });
  return newId;
}

/** What the health check needs for every track. */
export function allTracksForHealth(): Pick<
  TrackRow,
  'id' | 'artist' | 'title' | 'extension' | 'source_path' | 'cdg_path' | 'lrc_path'
>[] {
  return getDb().getAllSync(
    'SELECT id, artist, title, extension, source_path, cdg_path, lrc_path FROM tracks ORDER BY artist COLLATE NOCASE, title COLLATE NOCASE'
  );
}

/** What organizing into folders needs for every track. */
export function allTracksForOrganize(): Pick<TrackRow, 'id' | 'artist' | 'title' | 'source_path' | 'cdg_path' | 'lrc_path'>[] {
  return getDb().getAllSync(
    'SELECT id, artist, title, source_path, cdg_path, lrc_path FROM tracks ORDER BY artist COLLATE NOCASE, title COLLATE NOCASE'
  );
}

/** One row of the library table: everything the tag editor shows. */
export type TagRow = Pick<TrackRow, 'id' | 'artist' | 'title' | 'extension' | 'source_path' | 'cdg_path' | 'lrc_path' | 'disc_id'> & {
  album: string;
  year: string;
  track_no: string;
  tags_edited: number;
};

/** Every track with its tags, for the library table. */
export function allTracksForTags(): TagRow[] {
  return getDb().getAllSync(
    `SELECT id, artist, title, extension, source_path, cdg_path, lrc_path, disc_id, album, year, track_no, tags_edited
     FROM tracks ORDER BY artist COLLATE NOCASE, title COLLATE NOCASE`
  );
}

export type TagValues = { artist: string; title: string; album: string; disc_id: string; year: string; track_no: string };

/**
 * Saves edited tags for many tracks in one go. The tracks are marked as
 * edited, so a rescan keeps the KJ's artist, title and disc ID instead of
 * reading them from the file name again.
 */
export function saveTags(changes: { id: string; tags: TagValues }[], searchText: (artist: string, title: string) => string) {
  const db = getDb();
  db.withTransactionSync(() => {
    for (const { id, tags } of changes) {
      db.runSync(
        `UPDATE tracks SET artist = ?, title = ?, album = ?, disc_id = ?, year = ?, track_no = ?, search_text = ?, tags_edited = 1
         WHERE id = ?`,
        [tags.artist, tags.title, tags.album, tags.disc_id || null, tags.year, tags.track_no, searchText(tags.artist, tags.title), id]
      );
    }
  });
}
