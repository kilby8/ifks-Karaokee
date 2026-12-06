import { clampKey, clampTempo, engineParams, formatKey, formatTempo, formatTime } from '../player/keyTempo';
import { PlaybackClock } from '../player/playbackClock';

describe('key and tempo', () => {
  it('maps key to detune cents and tempo to playback rate independently', () => {
    expect(engineParams(-2, 1)).toEqual({ detune: -200, playbackRate: 1 });
    expect(engineParams(0, 0.9)).toEqual({ detune: 0, playbackRate: 0.9 });
    expect(engineParams(3, 1.1)).toEqual({ detune: 300, playbackRate: 1.1 });
  });

  it('clamps to usable ranges and avoids float drift', () => {
    expect(clampKey(9)).toBe(6);
    expect(clampKey(-1.4)).toBe(-1);
    expect(clampTempo(2)).toBe(1.3);
    expect(clampTempo(1 - 0.05 - 0.05)).toBe(0.9);
  });

  it('formats for the KJ display', () => {
    expect(formatKey(-2)).toBe('Key −2');
    expect(formatKey(0)).toBe('Key 0');
    expect(formatTempo(0.95)).toBe('Tempo −5%');
    expect(formatTime(125.9)).toBe('2:05');
  });
});

describe('PlaybackClock', () => {
  it('tracks song position through play, pause and seek', () => {
    const c = new PlaybackClock(200);
    c.play(10);
    expect(c.position(40)).toBe(30);
    c.pause(40);
    expect(c.position(100)).toBe(30);
    c.seek(120, 100);
    c.play(100);
    expect(c.position(110)).toBe(130);
  });

  it('accounts for tempo changes mid-song', () => {
    const c = new PlaybackClock(300);
    c.play(0);
    c.setTempo(0.5, 20); // 20s in at normal speed
    expect(c.position(40)).toBe(30); // +20s engine time at half speed = +10s of song
  });

  it('never runs past the end', () => {
    const c = new PlaybackClock(10);
    c.play(0);
    expect(c.position(60)).toBe(10);
    expect(c.remaining(60)).toBe(0);
  });
});
