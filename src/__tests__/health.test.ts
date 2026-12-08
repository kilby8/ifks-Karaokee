import { zipSync } from 'fflate';
import { fileIssues, groupIssues, quickIssues, removeByDefault } from '../library/healthCheck';
import { buildTrackRows } from '../metadata/metadataEngine';

const f = (path: string) => ({ path, name: path.split('/').pop()! });

const rows = buildTrackRows([
  f('/k/Oasis - Wonderwall.mp3'),
  f('/k/Oasis - Wonderwall.cdg'),
  f('/k/Queen - Bohemian Rhapsody.cdg'),
  f('/k/Adele - Hello.mp3'),
  f('/k/Hello.mp4'),
  f('/k/ABBA - SOS.zip'),
  f('/k/Toto - Africa.zip'),
  f('/k/Blur - Song 2.mp4'),
]);

describe('quick health check', () => {
  it('finds CDGs with no music, music with no lyrics, and names it could not read', () => {
    const issues = quickIssues(rows);
    const by = (kind: string) => issues.filter((i) => i.kind === kind).map((i) => i.track.title);
    expect(by('cdg-only')).toEqual(['Bohemian Rhapsody']);
    expect(by('no-lyrics')).toEqual(['Hello']);
    expect(by('unknown-name')).toEqual(['Hello']);
  });
});

describe('file health check', () => {
  it('finds missing, empty and broken files', async () => {
    const goodZip = zipSync({ 'SOS.mp3': new Uint8Array([1, 2]), 'SOS.cdg': new Uint8Array([3]) });
    const noMusicZip = zipSync({ 'readme.txt': new Uint8Array([1]) });
    const disk: Record<string, Uint8Array> = {
      '/k/Oasis - Wonderwall.mp3': new Uint8Array(10),
      '/k/Oasis - Wonderwall.cdg': new Uint8Array(0),
      '/k/Queen - Bohemian Rhapsody.cdg': new Uint8Array(5),
      '/k/Adele - Hello.mp3': new Uint8Array(5),
      '/k/Hello.mp4': new Uint8Array(5),
      '/k/ABBA - SOS.zip': goodZip,
      '/k/Toto - Africa.zip': noMusicZip,
    };
    const io = {
      fileSize: async (p: string) => (p in disk ? disk[p].length : null),
      readBytes: async (p: string) => disk[p],
    };
    const progress: number[] = [];
    const issues = await fileIssues(rows, io, (done) => progress.push(done));
    const by = (kind: string) => issues.filter((i) => i.kind === kind).map((i) => i.track.title);
    expect(by('missing')).toEqual(['Song 2']);
    expect(by('empty')).toEqual(['Wonderwall']);
    expect(by('broken-zip')).toEqual(['Africa']);
    expect(progress).toHaveLength(rows.length);
    // Wonderwall's MP3 is fine, only its CDG is empty: not ticked for removal.
    expect(issues.filter(removeByDefault).map((i) => i.track.title).sort()).toEqual(['Africa', 'Song 2']);
    expect(groupIssues(issues).map((g) => g.kind)).toEqual(['missing', 'empty', 'broken-zip']);
  });

  it('stops when asked', async () => {
    let calls = 0;
    const io = { fileSize: async () => (calls++, 1), readBytes: async () => new Uint8Array() };
    await fileIssues(rows, io, undefined, () => calls >= 2);
    expect(calls).toBe(2);
  });
});
