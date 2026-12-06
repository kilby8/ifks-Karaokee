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

import { nudgeSinger, restoreRotation, rotationOrder, serializeRotation, toggleHold } from '../show/rotation';

describe('rotation controls', () => {
  const order = (s: ReturnType<typeof createRotation>) => rotationOrder(s).map((x) => x.name);

  it('skips a singer on hold but keeps their place and song', () => {
    let s = show();
    const ann = findSinger(s, 'Ann')!;
    s = toggleHold(s, ann.id);
    expect(names(s)).toEqual(['Bob', 'Cat']);
    s = completeTurn(s).state; // Bob sang
    s = toggleHold(s, ann.id);
    expect(names(s)).toEqual(['Cat', 'Ann']);
    expect(findSinger(s, 'Ann')!.queue).toHaveLength(1);
  });

  it('moves singers up, down, to the top and to the bottom', () => {
    let s = completeTurn(show()).state; // Bob is up: Bob, Cat, Ann
    expect(order(s)).toEqual(['Bob', 'Cat', 'Ann']);
    s = nudgeSinger(s, findSinger(s, 'Ann')!.id, 'top');
    expect(order(s)).toEqual(['Ann', 'Bob', 'Cat']);
    s = nudgeSinger(s, findSinger(s, 'Ann')!.id, 'down');
    expect(order(s)).toEqual(['Bob', 'Ann', 'Cat']);
    s = nudgeSinger(s, findSinger(s, 'Bob')!.id, 'bottom');
    expect(order(s)).toEqual(['Ann', 'Cat', 'Bob']);
    s = nudgeSinger(s, findSinger(s, 'Bob')!.id, 'up');
    expect(order(s)).toEqual(['Ann', 'Bob', 'Cat']);
  });

  it('saves and restores a show', () => {
    let s = completeTurn(show()).state;
    s = toggleHold(s, findSinger(s, 'Cat')!.id);
    const restored = restoreRotation(serializeRotation(s), { 'ann|t1': { keyShift: -2, tempo: 1 } })!;
    expect(order(restored)).toEqual(order(s));
    expect(findSinger(restored, 'Ann')!.sungCount).toBe(1);
    expect(findSinger(restored, 'Cat')!.onHold).toBe(true);
    expect(restored.preferences['ann|t1'].keyShift).toBe(-2);
    expect(restoreRotation('not json', {})).toBeNull();
    expect(restoreRotation(null, {})).toBeNull();
  });
});

describe('finishing the right song', () => {
  it('credits the singer who actually sang, even after a reorder mid-song', () => {
    let s = show(); // Ann is up and starts singing
    const annRequest = nextUp(s)!.request.requestId;
    s = nudgeSinger(s, findSinger(s, 'Cat')!.id, 'top'); // KJ moves Cat up during Ann's song
    const { state, performance } = completeTurn(s, undefined, 1, annRequest);
    expect(performance?.singerName).toBe('Ann');
    expect(findSinger(state, 'Ann')!.sungCount).toBe(1);
    expect(findSinger(state, 'Cat')!.queue).toHaveLength(1);
    // The KJ put Cat at the front, so Cat goes next, then the round continues.
    expect(names(state)).toEqual(['Cat', 'Bob']);
  });
});
