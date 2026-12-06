/**
 * Tracks the song position (in seconds of the original recording) across
 * play, pause, seek and live tempo changes. The audio engine only reports its
 * own clock, which runs at wall-clock speed, so position = where we started
 * in the song + elapsed engine time × tempo, re-anchored on every change.
 */
export class PlaybackClock {
  private anchorSongTime = 0;
  private anchorEngineTime = 0;
  private tempo = 1;
  private playing = false;

  constructor(private readonly duration: number) {}

  position(engineNow: number): number {
    const t = this.playing ? this.anchorSongTime + (engineNow - this.anchorEngineTime) * this.tempo : this.anchorSongTime;
    return Math.max(0, Math.min(this.duration, t));
  }

  isPlaying() {
    return this.playing;
  }

  play(engineNow: number) {
    if (this.playing) return;
    this.anchorEngineTime = engineNow;
    this.playing = true;
  }

  pause(engineNow: number) {
    if (!this.playing) return;
    this.anchorSongTime = this.position(engineNow);
    this.playing = false;
  }

  seek(songTime: number, engineNow: number) {
    this.anchorSongTime = Math.max(0, Math.min(this.duration, songTime));
    this.anchorEngineTime = engineNow;
  }

  setTempo(tempo: number, engineNow: number) {
    this.anchorSongTime = this.position(engineNow);
    this.anchorEngineTime = engineNow;
    this.tempo = tempo;
  }

  remaining(engineNow: number) {
    return this.duration - this.position(engineNow);
  }
}
