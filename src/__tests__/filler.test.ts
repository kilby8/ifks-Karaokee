import { FillerQueue, fillerTracks, shuffled, trackName } from '../player/fillerPlaylist';

const entry = (name: string, isFolder = false) => ({ name, uri: `/music/${name}`, isFolder });

describe('filler music', () => {
  it('keeps only music files', () => {
    const tracks = fillerTracks([entry('b.MP3'), entry('a.m4a'), entry('notes.txt'), entry('song.cdg'), entry('Albums', true)]);
    expect(tracks.map((t) => t.name)).toEqual(['a.m4a', 'b.MP3']);
  });

  it('plays every song once before repeating, and never twice in a row', () => {
    const tracks = ['1', '2', '3', '4'].map((n) => entry(`${n}.mp3`));
    let seed = 7;
    const random = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    const q = new FillerQueue(tracks, random);
    const played = Array.from({ length: 40 }, () => q.next()!.name);
    for (let round = 0; round < 10; round++) {
      expect(new Set(played.slice(round * 4, round * 4 + 4)).size).toBe(4);
    }
    for (let i = 1; i < played.length; i++) expect(played[i]).not.toBe(played[i - 1]);
  });

  it('handles an empty or one-song folder', () => {
    expect(new FillerQueue([]).next()).toBeNull();
    const one = new FillerQueue([entry('only.mp3')]);
    expect(one.next()!.name).toBe('only.mp3');
    expect(one.next()!.name).toBe('only.mp3');
  });

  it('shuffles without losing songs', () => {
    expect(shuffled([1, 2, 3, 4, 5]).sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it('shows a clean song name', () => {
    expect(trackName('Tom_Petty - Free Fallin.mp3')).toBe('Tom Petty - Free Fallin');
  });
});
