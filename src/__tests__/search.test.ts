import { buildSearchText, normalizeText } from '../search/normalize';
import { buildCandidateFilters, rankTracks, textRelevance } from '../search/ranking';

const track = (artist: string, title: string, extra: Partial<{ is_top_hit: number; last_sung_at: number | null }> = {}) => ({
  artist,
  title,
  is_top_hit: 0,
  last_sung_at: null,
  ...extra,
});

const library = [
  track('Queen', 'Bohemian Rhapsody'),
  track('Queen', "Don't Stop Me Now"),
  track('Journey', "Don't Stop Believin'"),
  track('AC/DC', 'Back in Black'),
  track('Beyoncé', 'Halo'),
  track('Oasis', 'Wonderwall'),
];

describe('normalization', () => {
  it('treats apostrophes, slashes and accents the same when indexing and searching', () => {
    expect(normalizeText("Don't Stop")).toBe('dont stop');
    expect(normalizeText('AC/DC')).toBe('ac dc');
    expect(normalizeText('Beyoncé')).toBe('beyonce');
    expect(buildSearchText('AC/DC', 'Back in Black')).toBe('ac dc back in black acdc');
  });

  it('builds SQL filters that match stored search text', () => {
    const filters = buildCandidateFilters("don't stop")!;
    expect(filters.strict.params).toEqual(['%dont%', '%stop%']);
    const stored = buildSearchText('Journey', "Don't Stop Believin'");
    for (const p of filters.strict.params) expect(stored).toContain(p.replace(/%/g, ''));
  });
});

describe('ranking', () => {
  const top = (query: string) => rankTracks(query, library, 3)[0];

  it('finds songs regardless of word order', () => {
    expect(top('bohemian queen').title).toBe('Bohemian Rhapsody');
  });

  it('survives typos', () => {
    expect(top('bohemain rapsody').title).toBe('Bohemian Rhapsody');
    expect(top('wonderwal').title).toBe('Wonderwall');
  });

  it('matches punctuation and accents both ways', () => {
    expect(top("don't stop believin").artist).toBe('Journey');
    expect(top('dont stop believing').artist).toBe('Journey');
    expect(top('acdc').artist).toBe('AC/DC');
    expect(top('beyonce halo').artist).toBe('Beyoncé');
  });

  it('matches partial words while typing', () => {
    expect(textRelevance('bohem', 'Queen', 'Bohemian Rhapsody')).toBeGreaterThan(0.9);
  });

  it('drops unrelated songs', () => {
    expect(rankTracks('zzzz', library, 10)).toHaveLength(0);
  });

  it('boosts top hits and recently sung songs among equal matches', () => {
    const now = Date.now();
    const ranked = rankTracks(
      'queen',
      [track('Queen', 'A'), track('Queen', 'B', { is_top_hit: 1 }), track('Queen', 'C', { last_sung_at: now - 1000 })],
      3,
      now
    );
    expect(ranked.map((r) => r.title)).toEqual(['B', 'C', 'A']);
  });
});
