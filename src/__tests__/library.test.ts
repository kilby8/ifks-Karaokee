import { buildLibraryFilter, matchesLibraryTerm } from '../library/librarySearch';
import { allSelected, toggleSelectAll, toggleSelected, visibleSelection } from '../library/selection';
import { buildTrackRows } from '../metadata/metadataEngine';

const f = (path: string) => ({ path, name: path.split('/').pop()! });

describe('library cleanup search', () => {
  const rows = buildTrackRows([
    f('/k/Queen - Bohemian Rhapsody (Instrumental).mp3'),
    f('/k/Queen - Bohemian Rhapsody (Instrumental).cdg'),
    f('/k/Queen - Bohemian Rhapsody.mp3'),
    f('/k/SC8123-05 - Oasis - Wonderwall [MP3+G].zip'),
    f('/k/Adele - Hello (Karaoke Version).mp4'),
  ]);

  it('finds tags that song search strips from the title', () => {
    const instrumental = rows.filter((r) => matchesLibraryTerm(r, 'instrumental'));
    expect(instrumental).toHaveLength(1);
    expect(instrumental[0].title).toBe('Bohemian Rhapsody');
    expect(instrumental[0].cdg_path).toContain('(Instrumental).cdg');
  });

  it('matches case-insensitively, on all words, and on disc codes and brackets', () => {
    expect(rows.filter((r) => matchesLibraryTerm(r, 'INSTRUMENTAL queen'))).toHaveLength(1);
    expect(rows.filter((r) => matchesLibraryTerm(r, 'sc8123'))).toHaveLength(1);
    expect(rows.filter((r) => matchesLibraryTerm(r, '[mp3+g]'))).toHaveLength(1);
    expect(rows.filter((r) => matchesLibraryTerm(r, 'karaoke version'))).toHaveLength(1);
    expect(rows.filter((r) => matchesLibraryTerm(r, ''))).toHaveLength(rows.length);
  });

  it('builds a literal SQL filter', () => {
    expect(buildLibraryFilter('Instrumental  100%')).toEqual({
      where: expect.stringContaining('instr('),
      params: ['instrumental', '100%'],
    });
    expect(buildLibraryFilter('   ')).toEqual({ where: '1 = 1', params: [] });
  });
});

describe('selection', () => {
  const visible = ['a', 'b', 'c'];

  it('select all selects every visible row, pressing again clears them', () => {
    let s = toggleSelectAll(new Set(), visible);
    expect(allSelected(s, visible)).toBe(true);
    s = toggleSelectAll(s, visible);
    expect(s.size).toBe(0);
  });

  it('select all fills in a partial selection', () => {
    const s = toggleSelectAll(toggleSelected(new Set(), 'b'), visible);
    expect([...s].sort()).toEqual(visible);
  });

  it('only deletes rows that are still visible after the search changes', () => {
    const s = toggleSelectAll(new Set(), visible);
    expect(visibleSelection(s, ['b', 'z'])).toEqual(['b']);
  });

  it('never reports "all selected" for an empty list', () => {
    expect(allSelected(new Set(['a']), [])).toBe(false);
  });
});
