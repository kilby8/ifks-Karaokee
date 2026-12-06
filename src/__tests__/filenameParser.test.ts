import { parseKaraokeFilename } from '../metadata/filenameParser';

describe('parseKaraokeFilename', () => {
  it.each([
    ['Queen - Bohemian Rhapsody.mp3', 'Queen', 'Bohemian Rhapsody', null],
    ['Queen - Bohemian Rhapsody [MP3+G].zip', 'Queen', 'Bohemian Rhapsody', null],
    ['SC8123-05 - Queen - Bohemian Rhapsody.cdg', 'Queen', 'Bohemian Rhapsody', 'SC8123-05'],
    ['SF001-01 - Oasis - Wonderwall (Karaoke Version).mp3', 'Oasis', 'Wonderwall', 'SF001-01'],
    ['SC8123-05 Queen - Bohemian Rhapsody.mp3', 'Queen', 'Bohemian Rhapsody', 'SC8123-05'],
    ['Jay-Z - Empire State of Mind.mp4', 'Jay-Z', 'Empire State of Mind', null],
    ['AC_DC_-_Back_In_Black.mp3', 'AC DC', 'Back In Black', null],
    ['05 - Journey - Don\'t Stop Believin\'.mp3', 'Journey', "Don't Stop Believin'", null],
    ['The Rolling Stones - (I Can\'t Get No) Satisfaction.mp3', 'The Rolling Stones', "(I Can't Get No) Satisfaction", null],
    ['Mr. Mister - Broken Wings.mp3', 'Mr. Mister', 'Broken Wings', null],
  ])('%s', (file, artist, title, discId) => {
    const parsed = parseKaraokeFilename(file);
    expect(parsed.artist).toBe(artist);
    expect(parsed.title).toBe(title);
    expect(parsed.discId).toBe(discId);
  });

  it('keeps the whole name as the title when there is no separator', () => {
    const parsed = parseKaraokeFilename('Bohemian_Rhapsody_Queen.cdg');
    expect(parsed).toMatchObject({ artist: 'Unknown Artist', title: 'Bohemian Rhapsody Queen', extension: 'cdg' });
  });

  it('ignores folders in the path', () => {
    expect(parseKaraokeFilename('/sdcard/Karaoke/Abba - Waterloo.mp3').title).toBe('Waterloo');
  });
});
