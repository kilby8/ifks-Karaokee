import { buildTrackRows } from '../metadata/metadataEngine';
import { copyLabel, extraCopyIds, findDuplicateGroups, songKey } from '../library/duplicates';

const f = (path: string) => ({ path, name: path.split('/').pop()! });

describe('songKey', () => {
  it('matches the same song written different ways', () => {
    const key = songKey('The Beatles', 'Let It Be');
    expect(songKey('Beatles, The', 'Let it be')).toBe(key);
    expect(songKey('beatles', 'LET IT BE (feat. Billy Preston)')).toBe(key);
    expect(songKey('Beyoncé', 'Halo')).toBe(songKey('Beyonce', 'Halo'));
    expect(songKey('Simon & Garfunkel', "Mrs. Robinson")).toBe(songKey('Simon and Garfunkel', 'Mrs Robinson'));
    expect(songKey('Guns N’ Roses', "Sweet Child O' Mine")).toBe(songKey("Guns N' Roses", 'Sweet Child O Mine'));
  });

  it('keeps different songs apart', () => {
    expect(songKey('Queen', 'Bohemian Rhapsody')).not.toBe(songKey('Queen', 'Somebody to Love'));
    expect(songKey('Adele', 'Hello')).not.toBe(songKey('Lionel Richie', 'Hello'));
  });

  it('skips songs with no artist', () => {
    expect(songKey('Unknown Artist', 'Hello')).toBeNull();
    expect(songKey('', 'Hello')).toBeNull();
  });
});

describe('findDuplicateGroups', () => {
  const rows = buildTrackRows([
    f('/k/SC8123-05 - Oasis - Wonderwall.mp3'),
    f('/k/SC8123-05 - Oasis - Wonderwall.cdg'),
    f('/k/Oasis - Wonderwall.mp3'),
    f('/k/old/SF045-02 - Oasis - Wonderwall [MP3+G].zip'),
    f('/k/Adele - Hello (Karaoke Version).mp4'),
    f('/k/Hello.mp3'),
    f('/k/Unknown/Hello.mp3'),
  ]);

  it('groups copies of one song with the best copy first', () => {
    const groups = findDuplicateGroups(rows);
    expect(groups).toHaveLength(1);
    const [wonderwall] = groups;
    expect(wonderwall.copies.map((c) => c.extension)).toEqual(['mp3+g', 'zip', 'mp3']);
    expect(copyLabel(wonderwall.copies[0])).toBe('MP3+G · SC8123-05');
  });

  it('prefers the copy singers have used when formats tie', () => {
    const a = { id: 'a', artist: 'X', title: 'Y', extension: 'mp3+g', source_path: '/a', disc_id: null, play_count: 0 };
    const b = { ...a, id: 'b', source_path: '/b', play_count: 4 };
    expect(findDuplicateGroups([a, b])[0].copies[0].id).toBe('b');
  });

  it('ticks every copy except the keeper', () => {
    const groups = findDuplicateGroups(rows);
    const extras = extraCopyIds(groups);
    expect(extras).toHaveLength(2);
    expect(extras).not.toContain(groups[0].copies[0].id);
  });
});
