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

/** Opens the database and creates the tables the first time it is used. */
export function getDb(): SQLite.SQLiteDatabase {
  if (!database) {
    database = SQLite.openDatabaseSync('ikfs.db');
    database.execSync(SCHEMA);
  }
  return database;
}

export function initDatabase() {
  getDb();
}

const UPSERT_SQL = `INSERT INTO tracks (id, artist, title, extension, source_path, cdg_path, lrc_path, disc_id, search_text, is_top_hit, play_count, last_sung_at, metadata_json)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(source_path) DO UPDATE SET
    artist=excluded.artist,
    title=excluded.title,
    extension=excluded.extension,
    cdg_path=excluded.cdg_path,
    lrc_path=excluded.lrc_path,
    disc_id=excluded.disc_id,
    search_text=excluded.search_text,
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
