import { getDb } from '../db/database';
import { buildCandidateFilters, rankTracks } from './ranking';

export type SearchResult = {
  id: string;
  artist: string;
  title: string;
  score: number;
  is_top_hit: number;
  last_sung_at: number | null;
};

type CandidateRow = Omit<SearchResult, 'score'>;

const CANDIDATE_LIMIT = 2000;

export function smartSearch(query: string, limit = 40): SearchResult[] {
  const filters = buildCandidateFilters(query);
  if (!filters) return [];
  const db = getDb();
  const fetch = ({ where, params }: { where: string; params: string[] }) =>
    db.getAllSync<CandidateRow>(
      `SELECT id, artist, title, is_top_hit, last_sung_at
       FROM tracks
       WHERE ${where}
       ORDER BY is_top_hit DESC, last_sung_at DESC
       LIMIT ${CANDIDATE_LIMIT}`,
      params
    );

  const exact = rankTracks(query, fetch(filters.strict), limit);
  if (exact.length >= limit) return exact;

  // Not enough whole-word hits (typo, partial word): widen and re-rank.
  return rankTracks(query, fetch(filters.loose), limit);
}
