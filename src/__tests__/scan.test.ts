import { zipSync, strToU8 } from 'fflate';
import { collectKaraokeFiles, EntryLike, FolderLike } from '../library/folderWalk';
import { findZipSongParts, readZipSong } from '../library/zipSong';

type FakeFolder = FolderLike & { kind: 'folder' };
const file = (uri: string): EntryLike => ({ uri, name: uri.split('/').pop()! });
const folder = (uri: string, children: EntryLike[] | 'unreadable'): FakeFolder => ({
  kind: 'folder',
  uri,
  name: uri.split('/').pop()!,
  list: () => {
    if (children === 'unreadable') throw new Error('no access');
    return children;
  },
});
const isFolder = (e: EntryLike): e is FolderLike => (e as FakeFolder).kind === 'folder';

describe('collectKaraokeFiles', () => {
  it('walks nested folders, keeps karaoke files, skips hidden and unreadable folders', async () => {
    const root = folder('/k', [
      file('/k/A - B.mp3'),
      file('/k/A - B.cdg'),
      file('/k/cover.jpg'),
      folder('/k/SC', [file('/k/SC/C - D.zip'), folder('/k/SC/deep', [file('/k/SC/deep/E - F.MP4')])]),
      folder('/k/.thumbnails', [file('/k/.thumbnails/x.mp3')]),
      folder('/k/locked', 'unreadable'),
    ]);
    const progress = jest.fn();
    const { files, unreadable } = await collectKaraokeFiles(root, isFolder, progress);
    expect(files.map((f) => f.path).sort()).toEqual(['/k/A - B.cdg', '/k/A - B.mp3', '/k/SC/C - D.zip', '/k/SC/deep/E - F.MP4']);
    expect(unreadable).toEqual(['/k/locked']);
    expect(progress).toHaveBeenLastCalledWith(expect.objectContaining({ filesFound: 4 }));
  });

  it('handles very deep trees without recursion', async () => {
    let node: FakeFolder = folder('/d/leaf', [file('/d/leaf/A - B.mp3')]);
    for (let i = 0; i < 5000; i += 1) node = folder(`/d/${i}`, [node]);
    const { files } = await collectKaraokeFiles(node, isFolder);
    expect(files).toHaveLength(1);
  });
});

describe('karaoke zips', () => {
  it('picks the matching mp3 and cdg and ignores macOS junk', () => {
    expect(
      findZipSongParts(['__MACOSX/._Song.mp3', 'Other.mp3', 'Song.mp3', 'Song.cdg', 'Song.lrc', 'folder/', '._Song.cdg'])
    ).toEqual({ audio: 'Song.mp3', cdg: 'Song.cdg', lrc: 'Song.lrc', video: null });
  });

  it('reads only the playable files from a real zip', () => {
    const zip = zipSync({
      'Queen - Bohemian Rhapsody.mp3': strToU8('mp3-bytes'),
      'Queen - Bohemian Rhapsody.cdg': strToU8('cdg-bytes'),
      'readme.txt': strToU8('ignore me'),
    });
    const { parts, files } = readZipSong(zip);
    expect(parts.audio).toBe('Queen - Bohemian Rhapsody.mp3');
    expect(Object.keys(files).sort()).toEqual(['Queen - Bohemian Rhapsody.cdg', 'Queen - Bohemian Rhapsody.mp3']);
    expect(new TextDecoder().decode(files[parts.cdg!])).toBe('cdg-bytes');
  });

  it('rejects a zip with nothing to play', () => {
    expect(() => readZipSong(zipSync({ 'notes.txt': strToU8('x') }))).toThrow('no audio or video');
  });
});
