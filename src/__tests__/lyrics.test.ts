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

  it('finds the active and next line and CDG frame', () => {
    const frames = [0, 100, 200, 300].map((atMs) => ({ atMs, bitmap: new Uint8ClampedArray(), width: 0, height: 0 }));
    const state = getSyncedLyricState(2600, lines, frames);
    expect(state.activeLine?.text).toBe('Two');
    expect(state.nextLine?.text).toBe('Three');
    expect(state.activeCdgFrame?.atMs).toBe(300);
    expect(getSyncedLyricState(150, lines, frames).activeCdgFrame?.atMs).toBe(100);
    expect(getSyncedLyricState(500, lines, frames).activeLine).toBeNull();
  });
});
