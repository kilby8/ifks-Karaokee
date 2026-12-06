export type ParsedFilename = {
  artist: string;
  title: string;
  extension: string;
  rawName: string;
  /** Disc / track code from the filename, e.g. "SC8123-05". */
  discId: string | null;
};

const UNKNOWN_ARTIST = 'Unknown Artist';
const UNKNOWN_TITLE = 'Unknown Title';

/** Bracket text that describes the file, not the song: "(Karaoke Version)", "[MP3+G]". */
const KARAOKE_TAG_RE = /karaoke|instrumental|version|vocals?|mp3|cdg|\bkv\b|backing|minus one|no lead/i;

/**
 * Disc codes from karaoke labels: "SC8123-05", "SF001-01", "CB30001-02",
 * "PHM1204-03", "SC8123", "ZOOM10021". Letters then at least two digits, no spaces.
 */
const DISC_ID_RE = /^[a-z]{1,6}[-_ ]?\d{2,}(?:[-_ ]?\d{1,3})?[a-z]?$/i;

function stripTags(value: string) {
  return value
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\(([^)]*)\)/g, (whole, inner: string) => (KARAOKE_TAG_RE.test(inner) ? ' ' : whole))
    .replace(/\{[^}]*\}/g, ' ');
}

function tidy(value: string) {
  return value.replace(/\s+/g, ' ').replace(/^[\s\-–—]+|[\s\-–—]+$/g, '').trim();
}

export function parseKaraokeFilename(fileName: string): ParsedFilename {
  const baseName = fileName.split(/[\\/]/).pop() || fileName;
  const dot = baseName.lastIndexOf('.');
  const extension = dot > 0 ? baseName.slice(dot + 1).toLowerCase() : '';
  const rawName = dot > 0 ? baseName.slice(0, dot) : baseName;

  // Underscores are word separators in most rips.
  const cleaned = stripTags(rawName).replace(/_/g, ' ');
  // Split on dashes with spaces around them, so "Jay-Z" and "AC-DC" stay intact.
  let parts = cleaned.split(/\s+[-–—]+\s+|\s*[–—]\s*/).map(tidy).filter(Boolean);

  let discId: string | null = null;
  if (parts.length > 1 && DISC_ID_RE.test(parts[0].replace(/\s+/g, ''))) {
    discId = parts[0].replace(/\s+/g, '');
    parts = parts.slice(1);
  } else if (parts.length) {
    // "SC8123-05 Artist - Title": a disc code followed by a space, not a dash.
    const match = parts[0].match(/^([a-z]{1,6}\d{2,}(?:-\d{1,3})?)\s+(.+)$/i);
    if (match) {
      discId = match[1];
      parts = [tidy(match[2]), ...parts.slice(1)];
    }
  }

  // A trailing track number such as "Artist - Title - 05" is noise too.
  if (parts.length > 2 && /^\d{1,3}$/.test(parts[parts.length - 1])) parts = parts.slice(0, -1);
  // A leading track number such as "05 - Artist - Title".
  if (parts.length > 2 && /^\d{1,3}$/.test(parts[0])) parts = parts.slice(1);

  if (parts.length >= 2) {
    return {
      artist: parts[0],
      title: parts.slice(1).join(' - '),
      extension,
      rawName,
      discId,
    };
  }

  // No separator: we cannot tell artist from title, so keep the whole name as the
  // title rather than guessing and splitting a song name in half.
  return {
    artist: UNKNOWN_ARTIST,
    title: parts[0] || UNKNOWN_TITLE,
    extension,
    rawName,
    discId,
  };
}
