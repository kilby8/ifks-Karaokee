const store: Record<string, string> = {};
const moved: { oldId: string; source: string }[] = [];
jest.mock('../db/database', () => ({
  getSetting: (k: string) => store[k] ?? null,
  setSetting: (k: string, v: string) => (store[k] = v),
  moveTrackFiles: (oldId: string, p: { source_path: string }) => {
    moved.push({ oldId, source: p.source_path });
    return `track:${p.source_path}`;
  },
}));
jest.mock('../platform/files', () => ({ files: {} }));

import { applyRenames, lastRenameCount, undoLastRename } from '../library/renameRunner';
import { fixCase, RenamePlanItem } from '../library/renamePlan';

const move = (from: string, toName: string) => ({ from, to: '', toName });
const plan: RenamePlanItem[] = [
  { trackId: 'track:/k/a.mp3', newStem: 'A', moves: { source: move('/k/a.mp3', 'A.mp3'), cdg: move('/k/a.cdg', 'A.cdg'), lrc: null } },
  { trackId: 'track:/k/b.mp3', newStem: 'B', moves: { source: move('/k/b.mp3', 'B.mp3'), cdg: move('/k/b.cdg', 'B.cdg'), lrc: null } },
];

describe('applyRenames', () => {
  it('renames pairs, puts a half-done pair back, and can undo', async () => {
    const disk = new Set(['/k/a.mp3', '/k/a.cdg', '/k/b.mp3', '/k/b.cdg']);
    const rename = async (uri: string, name: string) => {
      if (name === 'B.cdg') throw new Error('locked');
      const to = uri.slice(0, uri.lastIndexOf('/') + 1) + name;
      disk.delete(uri);
      disk.add(to);
      return to;
    };
    const result = await applyRenames(plan, undefined, rename);
    expect(result.renamed).toBe(1);
    expect(result.failed).toEqual([{ name: 'b.mp3', error: 'locked' }]);
    // b.mp3 was renamed, then put back when its CDG failed.
    expect([...disk].sort()).toEqual(['/k/A.cdg', '/k/A.mp3', '/k/b.cdg', '/k/b.mp3']);
    expect(moved).toEqual([{ oldId: 'track:/k/a.mp3', source: '/k/A.mp3' }]);
    expect(lastRenameCount()).toBe(1);

    const undone = await undoLastRename(undefined, rename);
    expect(undone.renamed).toBe(1);
    expect([...disk].sort()).toEqual(['/k/a.cdg', '/k/a.mp3', '/k/b.cdg', '/k/b.mp3']);
    expect(lastRenameCount()).toBe(0);
  });
});

describe('fixCase', () => {
  it('title-cases names written in one case only', () => {
    expect(fixCase('queen')).toBe('Queen');
    expect(fixCase('SWEET CAROLINE', true)).toBe('Sweet Caroline');
    expect(fixCase('SWEET CAROLINE')).toBe('SWEET CAROLINE');
    expect(fixCase('ABBA', true)).toBe('ABBA');
    expect(fixCase("don't stop me now")).toBe("Don't Stop Me Now");
    expect(fixCase('the sound of silence')).toBe('The Sound of Silence');
    expect(fixCase('AC DC')).toBe('AC DC');
    expect(fixCase('blink-182')).toBe('Blink-182');
    expect(fixCase('Bohemian Rhapsody')).toBe('Bohemian Rhapsody');
    expect(fixCase('ABBA - Dancing Queen')).toBe('ABBA - Dancing Queen');
  });
});
