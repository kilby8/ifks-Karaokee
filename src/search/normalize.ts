/**
 * Shared text normalization. The same function must be used when indexing
 * tracks and when normalizing a query, otherwise punctuation makes matches fail
 * (e.g. "Don't Stop" vs "dont stop", "AC/DC" vs "ac dc").
 */
export function normalizeText(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // strip accents: "Beyoncé" -> "beyonce"
    .toLowerCase()
    .replace(/['’`]/g, '') // apostrophes join words: "don't" -> "dont"
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function tokenize(text: string): string[] {
  const normalized = normalizeText(text);
  return normalized ? normalized.split(' ') : [];
}

/**
 * Text stored in `tracks.search_text`. Besides the normalized words it holds a
 * squashed artist name so "acdc" finds "AC/DC" and "b52s" finds "The B-52's".
 */
export function buildSearchText(artist: string, title: string): string {
  const words = normalizeText(`${artist} ${title}`);
  const squashedArtist = normalizeText(artist).replace(/ /g, '');
  return squashedArtist && !words.split(' ').includes(squashedArtist)
    ? `${words} ${squashedArtist}`
    : words;
}
