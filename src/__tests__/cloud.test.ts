import { batches, cloudTrackId, removedTrackIds, toCloudSongs } from '../cloud/catalog';
import { requestPageLink } from '../cloud/config';
import { isJoinCode, makeJoinCode } from '../cloud/joinCode';

describe('cloud catalog', () => {
  const tracks = [
    { id: 'track:/storage/emulated/0/Karaoke/Journey - Dont Stop.zip', artist: 'Journey', title: "Don't Stop Believin'", extension: 'zip' },
    { id: 'track:/storage/emulated/0/Karaoke/Queen - Bohemian.mp3', artist: 'Queen', title: 'Bohemian Rhapsody', extension: 'mp3+g' },
  ];

  it('never sends file paths online', () => {
    const songs = toCloudSongs(tracks);
    expect(songs).toHaveLength(2);
    for (const s of songs) {
      expect(s.track_id).toMatch(/^[0-9a-f]{16}$/);
      expect(JSON.stringify(s)).not.toContain('/storage');
    }
    expect(songs[0]).toMatchObject({ artist: 'Journey', format: 'zip' });
  });

  it('gives each track a stable, distinct online id', () => {
    expect(cloudTrackId(tracks[0].id)).toBe(cloudTrackId(tracks[0].id));
    expect(cloudTrackId(tracks[0].id)).not.toBe(cloudTrackId(tracks[1].id));
    const ids = new Set(Array.from({ length: 20000 }, (_, i) => cloudTrackId(`track:/music/song ${i}.zip`)));
    expect(ids.size).toBe(20000);
  });

  it('skips duplicates and fills blanks', () => {
    const songs = toCloudSongs([tracks[0], tracks[0], { id: 'x', artist: '', title: '', extension: '' }]);
    expect(songs).toHaveLength(2);
    expect(songs[1]).toMatchObject({ artist: 'Unknown', title: 'x' });
  });

  it('finds songs removed from the library', () => {
    const songs = toCloudSongs(tracks);
    expect(removedTrackIds([songs[0].track_id, 'gone'], songs)).toEqual(['gone']);
  });

  it('splits uploads into batches', () => {
    expect(batches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});

describe('join codes', () => {
  it('are 5 easy-to-read characters', () => {
    for (let i = 0; i < 200; i++) {
      const code = makeJoinCode();
      expect(code).toMatch(/^[A-HJKMNP-Z2-9]{5}$/);
      expect(isJoinCode(code)).toBe(true);
    }
    expect(isJoinCode('ab')).toBe(false);
  });

  it('build the phone link', () => {
    expect(requestPageLink('ROCK4')).toBe('https://kilby8.github.io/ifks-Karaokee/?code=ROCK4');
  });
});
