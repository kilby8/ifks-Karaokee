const store: Record<string, string> = {};
const moved: { oldId: string; paths: object }[] = [];
jest.mock('../db/database', () => ({
  getSetting: (k: string) => store[k] ?? null,
  setSetting: (k: string, v: string) => (store[k] = v),
  moveTrackFiles: (oldId: string, paths: { source_path: string }) => {
    moved.push({ oldId, paths });
    return `track:${paths.source_path}`;
  },
}));
jest.mock('../platform/files', () => ({ files: {} }));

import { buildTrackRows } from '../metadata/metadataEngine';
import { foldersUnderRoot, letterFolder, planOrganize, targetFolders } from '../library/organizePlan';
import { applyOrganize, undoLastOrganize } from '../library/organizeRunner';

const f = (path: string) => ({ path, name: path.split('/').pop()! });

describe('organize plan', () => {
  it('picks artist folders', () => {
    expect(targetFolders('oasis', 'artist')).toEqual(['Oasis']);
    expect(targetFolders('The Beatles', 'letter-artist')).toEqual(['B', 'The Beatles']);
    expect(targetFolders('AC/DC', 'artist')).toEqual(['AC DC']);
    expect(targetFolders('Unknown Artist', 'artist')).toBeNull();
    expect(letterFolder('50 Cent')).toBe('#');
    expect(letterFolder('Édith Piaf')).toBe('E');
  });

  it('reads the folders under the karaoke folder, for paths and picker URIs', () => {
    expect(foldersUnderRoot('C:\\Karaoke', 'C:\\Karaoke\\Pop\\x.mp3')).toEqual(['Pop']);
    expect(foldersUnderRoot('/k/', '/k/x.mp3')).toEqual([]);
    expect(foldersUnderRoot('/k', '/other/x.mp3')).toBeNull();
    const root = 'content://com.android.externalstorage.documents/tree/primary%3AKaraoke';
    const file = `${root}/document/primary%3AKaraoke%2FO%2FOasis%2Fx.mp3`;
    expect(foldersUnderRoot(root, file)).toEqual(['O', 'Oasis']);
  });

  it('skips songs already in place and never moves two files onto one name', () => {
    const rows = buildTrackRows([
      f('/k/Oasis - Wonderwall.mp3'),
      f('/k/Oasis - Wonderwall.cdg'),
      f('/k/Oasis/Oasis - Champagne Supernova.mp3'),
      f('/k/old/Oasis - Champagne Supernova.mp3'),
      f('/k/Hello.mp3'),
    ]);
    const plan = planOrganize('/k', rows, 'artist');
    expect(plan.map((p) => p.files)).toEqual([['/k/Oasis - Wonderwall.mp3', '/k/Oasis - Wonderwall.cdg']]);
  });
});

describe('applyOrganize', () => {
  it('moves pairs, rolls back a half-moved pair, and undoes', async () => {
    const disk = new Set(['/k/a.mp3', '/k/a.cdg', '/k/b.mp3', '/k/b.cdg']);
    const ops = {
      ensureFolder: async (folder: string, name: string) => `${folder}/${name}`,
      parentFolder: (uri: string) => uri.slice(0, uri.lastIndexOf('/')),
      moveFile: async (uri: string, folder: string) => {
        if (uri === '/k/b.cdg') throw new Error('locked');
        const to = `${folder}/${uri.split('/').pop()}`;
        disk.delete(uri);
        disk.add(to);
        return to;
      },
    };
    const plan = [
      { trackId: 'track:/k/a.mp3', folders: ['A'], files: ['/k/a.mp3', '/k/a.cdg'], cdg_path: '/k/a.cdg', lrc_path: null },
      { trackId: 'track:/k/b.mp3', folders: ['B'], files: ['/k/b.mp3', '/k/b.cdg'], cdg_path: '/k/b.cdg', lrc_path: null },
    ];
    const result = await applyOrganize('/k', plan, undefined, ops);
    expect(result.moved).toBe(1);
    expect(result.failed[0].error).toBe('locked');
    expect([...disk].sort()).toEqual(['/k/A/a.cdg', '/k/A/a.mp3', '/k/b.cdg', '/k/b.mp3']);
    expect(moved[0]).toEqual({ oldId: 'track:/k/a.mp3', paths: { source_path: '/k/A/a.mp3', cdg_path: '/k/A/a.cdg', lrc_path: null } });

    const back = await undoLastOrganize(undefined, ops);
    expect(back.moved).toBe(1);
    expect([...disk].sort()).toEqual(['/k/a.cdg', '/k/a.mp3', '/k/b.cdg', '/k/b.mp3']);
    expect(moved[1]).toEqual({ oldId: 'track:/k/A/a.mp3', paths: { source_path: '/k/a.mp3', cdg_path: '/k/a.cdg', lrc_path: null } });
  });
});
