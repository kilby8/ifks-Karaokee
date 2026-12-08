import { buildTrackRows } from '../metadata/metadataEngine';
import { cleanStem, fileNameOf, planRenames, safeNamePart } from '../library/renamePlan';
import { safParentUri } from '../platform/files';

jest.mock('expo-file-system', () => ({ Directory: class {}, File: class {}, Paths: {} }));

const f = (path: string) => ({ path, name: path.split('/').pop()! });

describe('clean names', () => {
  it('builds the name from artist, title and disc', () => {
    const t = { id: 'a', artist: 'Oasis', title: 'Wonderwall', source_path: '/k/x.mp3', cdg_path: null, lrc_path: null, disc_id: 'sc8123-05' };
    expect(cleanStem(t, 'artist-title')).toBe('Oasis - Wonderwall');
    expect(cleanStem(t, 'disc-artist-title')).toBe('SC8123-05 - Oasis - Wonderwall');
    expect(cleanStem({ ...t, disc_id: null }, 'disc-artist-title')).toBe('Oasis - Wonderwall');
    expect(cleanStem({ ...t, artist: 'Unknown Artist' }, 'artist-title')).toBeNull();
  });

  it('removes characters Windows refuses', () => {
    expect(safeNamePart('AC/DC')).toBe('AC DC');
    expect(safeNamePart('What?  Now: "Yes"...')).toBe('What Now Yes');
  });

  it('reads names from Android picker URIs', () => {
    const uri = 'content://com.android.externalstorage.documents/tree/primary%3AKaraoke/document/primary%3AKaraoke%2Fsub%2FOasis%20-%20Wonderwall.mp3';
    expect(fileNameOf(uri)).toBe('Oasis - Wonderwall.mp3');
    expect(safParentUri(uri)).toBe(
      'content://com.android.externalstorage.documents/tree/primary%3AKaraoke/document/primary%3AKaraoke%2Fsub'
    );
    expect(safParentUri('/k/file.mp3')).toBeNull();
  });
});

describe('planRenames', () => {
  const rows = buildTrackRows([
    f('/k/oasis_-_wonderwall (Karaoke Version).mp3'),
    f('/k/oasis_-_wonderwall (Karaoke Version).cdg'),
    f('/k/Oasis - Wonderwall.zip'),
    f('/k/SC8123-05 - Queen - Bohemian Rhapsody.mp4'),
    f('/k/Adele - Hello.mp3'),
    f('/k/Hello.mp3'),
  ]);

  it('renames MP3 and CDG together and never reuses a taken name', () => {
    const plan = planRenames(rows, 'artist-title');
    const byOld = Object.fromEntries(plan.map((p) => [fileNameOf(p.moves.source.from), p]));
    // "Oasis - Wonderwall" is taken by the zip, so the MP3+G pair gets "(2)".
    const pair = byOld['oasis_-_wonderwall (Karaoke Version).mp3'];
    expect(pair.moves.source.toName).toBe('Oasis - Wonderwall (2).mp3');
    expect(pair.moves.cdg!.toName).toBe('Oasis - Wonderwall (2).cdg');
    expect(pair.moves.cdg!.to).toBe('/k/Oasis - Wonderwall (2).cdg');
    expect(byOld['SC8123-05 - Queen - Bohemian Rhapsody.mp4'].moves.source.toName).toBe('Queen - Bohemian Rhapsody.mp4');
    // Already clean, or no artist: left alone.
    expect(byOld['Oasis - Wonderwall.zip']).toBeUndefined();
    expect(byOld['Adele - Hello.mp3']).toBeUndefined();
    expect(byOld['Hello.mp3']).toBeUndefined();
  });

  it('keeps disc codes in the disc style', () => {
    const plan = planRenames(rows, 'disc-artist-title');
    expect(plan.find((p) => p.moves.source.from.endsWith('.mp4'))).toBeUndefined();
  });

  it('gives two songs that clean to the same name different names', () => {
    const two = buildTrackRows([f('/k/a/Queen - Under Pressure.mp3'), f('/k/a/queen_-_under_pressure (karaoke).mp4')]);
    const plan = planRenames(two, 'artist-title');
    expect(plan).toHaveLength(1);
    expect(plan[0].moves.source.toName).toBe('Queen - Under Pressure (2).mp4');
  });
});
