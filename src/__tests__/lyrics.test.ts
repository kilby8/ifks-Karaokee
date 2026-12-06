import { parseLrc } from '../lyrics/lrcParser';
import { getSyncedLyricState } from '../lyrics/lyricSyncEngine';

describe('lyrics', () => {
  const lines = parseLrc('[00:01.00]One\r\n[00:02.50]Two\n[00:04]Three');

  it('parses lrc timestamps', () => {
    expect(lines.map((l) => [l.timeMs, l.text])).toEqual([
      [1000, 'One'],
      [2500, 'Two'],
      [4000, 'Three'],
    ]);
  });

  it('finds the active and next line', () => {
    const state = getSyncedLyricState(2600, lines);
    expect(state.activeLine?.text).toBe('Two');
    expect(state.nextLine?.text).toBe('Three');
    expect(getSyncedLyricState(500, lines).activeLine).toBeNull();
  });
});
