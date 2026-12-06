import { groupKaraokeFiles } from '../metadata/libraryGrouping';
import { buildTrackRows } from '../metadata/metadataEngine';

const f = (path: string) => ({ path, name: path.split('/').pop()! });

describe('groupKaraokeFiles', () => {
  it('pairs an mp3 and cdg with the same name into one MP3+G song', () => {
    const entries = groupKaraokeFiles([f('/k/Abba - Waterloo.mp3'), f('/k/Abba - Waterloo.CDG')]);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      format: 'mp3+g',
      audioPath: '/k/Abba - Waterloo.mp3',
      cdgPath: '/k/Abba - Waterloo.CDG',
    });
  });

  it('keeps same-named songs in different folders apart', () => {
    expect(groupKaraokeFiles([f('/a/Song.mp3'), f('/b/Song.cdg')])).toHaveLength(2);
  });

  it('pairs lrc lyrics with audio and drops lone lrc and other files', () => {
    const entries = groupKaraokeFiles([
      f('/k/A - B.mp3'),
      f('/k/A - B.lrc'),
      f('/k/Orphan.lrc'),
      f('/k/cover.jpg'),
      f('/k/C - D.zip'),
    ]);
    expect(entries.map((e) => e.format).sort()).toEqual(['mp3+lrc', 'zip']);
  });
});

describe('buildTrackRows', () => {
  it('builds one searchable row per song', () => {
    const rows = buildTrackRows([f('/k/AC-DC - Highway to Hell.mp3'), f('/k/AC-DC - Highway to Hell.cdg')]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      artist: 'AC-DC',
      title: 'Highway to Hell',
      extension: 'mp3+g',
      source_path: '/k/AC-DC - Highway to Hell.mp3',
      cdg_path: '/k/AC-DC - Highway to Hell.cdg',
    });
    expect(rows[0].search_text).toContain('acdc');
  });
});
