import { normalizeText, tokenize } from './normalize';

export type RankableTrack = {
  artist: string;
  title: string;
  is_top_hit: number;
  last_sung_at: number | null;
};

const RECENCY_DECAY_PERIOD_MS = 60 * 24 * 60 * 60 * 1000;
const TOP_HIT_BOOST_WEIGHT = 0.2;
const MAX_RECENCY_BOOST_WEIGHT = 0.15;

export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const curr = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }
  return prev[b.length];
}

/** How well one query word matches one word of the song (0..1). */
function wordSimilarity(queryWord: string, targetWord: string): number {
  if (targetWord === queryWord) return 1;
  if (targetWord.startsWith(queryWord)) return 0.95; // still typing: "bohem" -> "bohemian"
  const distance = editDistance(queryWord, targetWord);
  return Math.max(0, 1 - distance / Math.max(queryWord.length, targetWord.length));
}

/**
 * Text relevance in 0..1. Each query word is matched against its best word in
 * "artist title", so word order does not matter and typos cost a little, not
 * everything.
 */
export function textRelevance(query: string, artist: string, title: string): number {
  const queryWords = tokenize(query);
  if (!queryWords.length) return 0;
  const targetWords = tokenize(`${artist} ${title}`);
  const squashedArtist = normalizeText(artist).replace(/ /g, '');
  if (squashedArtist) targetWords.push(squashedArtist);
  if (!targetWords.length) return 0;

  let total = 0;
  for (const word of queryWords) {
    let best = 0;
    for (const target of targetWords) {
      best = Math.max(best, wordSimilarity(word, target));
      if (best === 1) break;
    }
    total += best;
  }
  return total / queryWords.length;
}

export function scoreTrack(query: string, track: RankableTrack, now = Date.now()): number {
  const topHitBoost = track.is_top_hit ? TOP_HIT_BOOST_WEIGHT : 0;
  const recencyBoost = track.last_sung_at
    ? Math.max(0, MAX_RECENCY_BOOST_WEIGHT * (1 - (now - track.last_sung_at) / RECENCY_DECAY_PERIOD_MS))
    : 0;
  return textRelevance(query, track.artist, track.title) + topHitBoost + recencyBoost;
}

/** Words that are too weak to count as a match on their own. */
export const MIN_RELEVANCE = 0.6;

export function rankTracks<T extends RankableTrack>(
  query: string,
  candidates: T[],
  limit: number,
  now = Date.now()
): (T & { score: number })[] {
  return candidates
    .map((track) => ({ track, relevance: textRelevance(query, track.artist, track.title) }))
    .filter(({ relevance }) => relevance >= MIN_RELEVANCE)
    .map(({ track }) => ({ ...track, score: scoreTrack(query, track, now) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/**
 * SQL WHERE clauses used to fetch candidates before ranking.
 * - `strict`: every query word appears somewhere (any order).
 * - `loose`: any query word's first 3 letters appear, which survives most typos.
 */
export function buildCandidateFilters(query: string): {
  strict: { where: string; params: string[] };
  loose: { where: string; params: string[] };
} | null {
  const words = tokenize(query);
  if (!words.length) return null;
  const like = (w: string) => `%${w.replace(/[%_]/g, '')}%`;
  const prefixes = Array.from(new Set(words.map((w) => w.slice(0, 3))));
  return {
    strict: {
      where: words.map(() => 'search_text LIKE ?').join(' AND '),
      params: words.map(like),
    },
    loose: {
      where: prefixes.map(() => 'search_text LIKE ?').join(' OR '),
      params: prefixes.map(like),
    },
  };
}
