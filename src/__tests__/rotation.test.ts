import {
  addSinger,
  completeTurn,
  createRotation,
  findSinger,
  moveSinger,
  nextUp,
  removeSinger,
  requestSong,
  skipTurn,
  upcoming,
} from '../show/rotation';

const names = (state: ReturnType<typeof createRotation>, n = 10) => upcoming(state, n).map((u) => u.singer.name);

function show() {
  let s = createRotation();
  s = requestSong(s, 'Ann', 't1');
  s = requestSong(s, 'Bob', 't2');
  s = requestSong(s, 'Cat', 't3');
  return s;
}

describe('singer rotation', () => {
  it('rotates fairly, one song per singer per round', () => {
    let s = show();
    s = requestSong(s, 'Ann', 't4');
    expect(names(s)).toEqual(['Ann', 'Bob', 'Cat', 'Ann']);
    s = completeTurn(s).state;
    expect(names(s)).toEqual(['Bob', 'Cat', 'Ann']);
  });

  it('adds a new singer at the end of the current round, not ahead of people waiting', () => {
    let s = completeTurn(show()).state; // Ann sang; Bob is up
    s = requestSong(s, 'Dan', 't9');
    expect(names(s)).toEqual(['Bob', 'Cat', 'Dan']);
    expect(s.singers.map((x) => x.name)).toEqual(['Ann', 'Dan', 'Bob', 'Cat']);
  });

  it('skips singers with nothing queued but keeps their place', () => {
    let s = show();
    s = completeTurn(s).state; // Ann sang, queue now empty
    s = completeTurn(s).state; // Bob
    expect(nextUp(s)?.singer.name).toBe('Cat');
    s = completeTurn(s).state; // Cat
    s = requestSong(s, 'Bob', 't5');
    expect(nextUp(s)?.singer.name).toBe('Bob');
    s = requestSong(s, 'Ann', 't6');
    expect(names(s)).toEqual(['Ann', 'Bob']);
  });

  it('treats singer names case-insensitively', () => {
    let s = requestSong(createRotation(), 'Mike', 't1');
    s = requestSong(s, '  mike ', 't2');
    expect(s.singers).toHaveLength(1);
    expect(findSinger(s, 'MIKE')?.queue).toHaveLength(2);
  });

  it('remembers each singer’s key and tempo for a song', () => {
    let s = requestSong(createRotation(), 'Ann', 'bohemian');
    s = completeTurn(s, { keyShift: -2, tempo: 0.95 }).state;
    s = requestSong(s, 'ann', 'bohemian');
    expect(nextUp(s)?.request.settings).toEqual({ keyShift: -2, tempo: 0.95 });
    // Another singer does not inherit Ann's key.
    s = requestSong(s, 'Bob', 'bohemian');
    expect(findSinger(s, 'Bob')!.queue[0].settings).toEqual({ keyShift: 0, tempo: 1 });
  });

  it('records history and counts', () => {
    const { state, performance } = completeTurn(show(), undefined, 123);
    expect(performance).toMatchObject({ singerName: 'Ann', trackId: 't1', at: 123 });
    expect(state.history).toHaveLength(1);
    expect(findSinger(state, 'Ann')!.sungCount).toBe(1);
  });

  it('skips a no-show without losing their song', () => {
    const s = skipTurn(show());
    expect(names(s)).toEqual(['Bob', 'Cat', 'Ann']);
  });

  it('keeps the next-up singer when reordering or removing', () => {
    let s = completeTurn(show()).state; // Bob up
    const cat = findSinger(s, 'Cat')!;
    s = moveSinger(s, cat.id, 0);
    expect(nextUp(s)?.singer.name).toBe('Bob');
    s = removeSinger(s, findSinger(s, 'Bob')!.id);
    expect(nextUp(s)?.singer.name).toBe('Cat');
  });

  it('ignores duplicate and rejects empty names', () => {
    const s = addSinger(createRotation(), 'Ann');
    expect(addSinger(s, 'ann')).toBe(s);
    expect(() => addSinger(s, '  ')).toThrow();
  });
});
