// Jest runs in Node, which has Buffer; the app's TypeScript setup does not know it.
declare const Buffer: any; // eslint-disable-line @typescript-eslint/no-explicit-any
import type { TagRow } from '../db/database';
import { applyEdit, clickSelect, commonTags, matchesSearch, shiftTags, sortRows, typeLabel } from '../library/tagEditing';
import { tagMp3, tagTarget, tagZip, writeTagsToFile } from '../library/tagWriter';
import { strToU8, unzipSync, zipSync } from 'fflate';

function row(id: string, over: Partial<TagRow> = {}): TagRow {
  return {
    id,
    artist: 'Artist ' + id,
    title: 'Title ' + id,
    extension: 'mp3+g',
    source_path: `/music/${id}.mp3`,
    cdg_path: `/music/${id}.cdg`,
    lrc_path: null,
    disc_id: '',
    album: '',
    year: '',
    track_no: '',
    tags_edited: 0,
    ...over,
  } as TagRow;
}

const tags = { artist: 'A', title: 'T', album: 'L', disc_id: 'SC8001-01', year: '1999', track_no: '1' };

describe('field shifts', () => {
  it('shifts left, right and swaps like the original app', () => {
    expect(shiftTags(tags, 'left')).toMatchObject({ artist: 'T', title: 'L', album: 'A' });
    expect(shiftTags(tags, 'right')).toMatchObject({ artist: 'L', title: 'A', album: 'T' });
    expect(shiftTags(tags, 'swap')).toMatchObject({ artist: 'T', title: 'A', album: 'L' });
  });
  it('left then right gets back to where it started', () => {
    expect(shiftTags(shiftTags(tags, 'left'), 'right')).toEqual(tags);
  });
});

describe('batch editing', () => {
  const rows = [row('1', { album: 'Sound Choice', year: '1999' }), row('2', { album: 'Sound Choice', year: '2001' })];
  it('shows shared fields and blanks the mixed ones', () => {
    const { values, mixed } = commonTags(rows);
    expect(values.album).toBe('Sound Choice');
    expect(values.year).toBe('');
    expect(mixed.has('year')).toBe(true);
    expect(mixed.has('album')).toBe(false);
  });
  it('a blank field keeps each song its own value', () => {
    const out = applyEdit(rows, { artist: '', title: '', album: 'SC', disc_id: '', year: '', track_no: '' });
    expect(out[0].tags).toMatchObject({ artist: 'Artist 1', album: 'SC', year: '1999' });
    expect(out[1].tags).toMatchObject({ artist: 'Artist 2', album: 'SC', year: '2001' });
  });
  it('for one song, a cleared field is saved blank', () => {
    const out = applyEdit([rows[0]], { artist: 'X', title: 'Y', album: '', disc_id: '', year: '', track_no: '' });
    expect(out[0].tags.album).toBe('');
  });
});

describe('table', () => {
  it('sorts years as numbers and puts blanks last', () => {
    const rows = [row('a', { year: '2001' }), row('b', { year: '' }), row('c', { year: '999' })];
    expect(sortRows(rows, 'year', 'asc').map((r) => r.id)).toEqual(['c', 'a', 'b']);
  });
  it('searches artist, title, album, disc ID and file name', () => {
    const r = row('x', { disc_id: 'SC8001' });
    expect(matchesSearch(r, 'sc8001 artist')).toBe(true);
    expect(matchesSearch(r, 'x.mp3')).toBe(true);
    expect(matchesSearch(r, 'nope')).toBe(false);
  });
  it('labels types', () => {
    expect(typeLabel(row('1'))).toBe('MP3+G');
    expect(typeLabel(row('1', { extension: 'zip' }))).toBe('ZIP');
  });
  it('selects with click, ctrl-click and shift-click', () => {
    const ids = ['a', 'b', 'c', 'd'];
    let s = clickSelect(new Set(), ids, 'b', null, {});
    expect([...s.selected]).toEqual(['b']);
    s = clickSelect(s.selected, ids, 'd', s.anchor, { shift: true });
    expect([...s.selected]).toEqual(['b', 'c', 'd']);
    s = clickSelect(s.selected, ids, 'c', s.anchor, { ctrl: true });
    expect([...s.selected].sort()).toEqual(['b', 'd']);
  });
});

// A tiny fake MP3: an old ID3v2 tag followed by audio bytes.
function fakeMp3(audio = 4000) {
  const old = new Uint8Array([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const body = new Uint8Array(audio).fill(0xaa);
  body[0] = 0xff;
  body[1] = 0xfb;
  const out = new Uint8Array(old.length + body.length);
  out.set(old);
  out.set(body, old.length);
  return out;
}

function readFrame(bytes: Uint8Array, id: string) {
  const text = Buffer.from(bytes).toString('latin1');
  return text.indexOf(id) >= 0;
}

/** Text frames are written as UTF-16. */
function hasText(bytes: Uint8Array, text: string) {
  return Buffer.from(bytes).indexOf(Buffer.from(text, 'utf16le')) >= 0;
}

describe('writing tags into files', () => {
  it('picks the file that holds the tags', () => {
    expect(tagTarget({ extension: 'mp3+g', source_path: '/a/b.mp3' })).toBe('mp3');
    expect(tagTarget({ extension: 'zip', source_path: '/a/b.ZIP' })).toBe('zip');
    expect(tagTarget({ extension: 'mp4', source_path: '/a/b.mp4' })).toBeNull();
  });
  it('writes ID3 frames, keeps the audio and never makes the file shorter', () => {
    const mp3 = fakeMp3();
    const out = tagMp3(mp3, tags);
    expect(out.length).toBeGreaterThanOrEqual(mp3.length);
    expect(readFrame(out, 'TPE1')).toBe(true);
    expect(readFrame(out, 'COMM')).toBe(true);
    expect(hasText(out, 'SC8001-01')).toBe(true);
    // The audio is the last part of the file, unchanged.
    expect(Buffer.from(out.slice(out.length - 4000)).equals(Buffer.from(mp3.slice(20)))).toBe(true);
  });
  it('a big old tag still gives a file that is not shorter', () => {
    const big = fakeMp3();
    big[9] = 0x7f; // claims a large old tag; the writer strips it
    const out = tagMp3(big, tags);
    expect(out.length).toBeGreaterThanOrEqual(big.length);
  });
  it('tags the MP3 inside a zip and keeps the CDG', () => {
    const zip = zipSync({ 'song.mp3': fakeMp3(), 'song.cdg': strToU8('cdg data') });
    const out = unzipSync(tagZip(zip, tags));
    expect(Buffer.from(out['song.cdg']).toString()).toBe('cdg data');
    expect(hasText(out['song.mp3'], 'SC8001-01')).toBe(true);
  });
  it('writes through the file API and skips formats without tags', async () => {
    const disk = new Map<string, Uint8Array>([['/m/a.mp3', fakeMp3()]]);
    const io = {
      readBytes: async (u: string) => disk.get(u)!,
      replaceBytes: async (u: string, d: Uint8Array) => void disk.set(u, d),
    };
    expect(await writeTagsToFile({ extension: 'mp3+g', source_path: '/m/a.mp3' }, tags, io)).toBe(true);
    expect(Buffer.from(disk.get('/m/a.mp3')!).toString('latin1')).toContain('TIT2');
    expect(await writeTagsToFile({ extension: 'mp4', source_path: '/m/b.mp4' }, tags, io)).toBe(false);
  });
});
