import { files } from '../platform/files';
import { AudioBuffer, AudioBufferSourceNode, AudioContext } from 'react-native-audio-api';
import { clampKey, clampTempo, engineParams } from './keyTempo';
import { PlaybackClock } from './playbackClock';

/**
 * One-song-at-a-time player with independent key (semitones) and tempo.
 * The song is decoded into memory once (about 10 MB per minute of stereo audio),
 * which makes seeking and live key/tempo changes instant.
 */
export class KaraokePlayer {
  private context = new AudioContext();
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  private clock: PlaybackClock | null = null;
  private keyShift = 0;
  private tempo = 1;
  /** Called once when the song plays to the end (not on stop/pause). */
  onEnded: (() => void) | null = null;

  get duration() {
    return this.buffer?.duration ?? 0;
  }

  get position() {
    return this.clock?.position(this.context.currentTime) ?? 0;
  }

  get isPlaying() {
    return this.clock?.isPlaying() ?? false;
  }

  get settings() {
    return { keyShift: this.keyShift, tempo: this.tempo };
  }

  async load(audioUri: string, settings: { keyShift: number; tempo: number } = { keyShift: 0, tempo: 1 }) {
    this.stop();
    const bytes = await files.readBytes(audioUri);
    const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    this.buffer = await this.context.decodeAudioData(arrayBuffer);
    this.clock = new PlaybackClock(this.buffer.duration);
    this.keyShift = clampKey(settings.keyShift);
    this.tempo = clampTempo(settings.tempo);
    this.clock.setTempo(this.tempo, this.context.currentTime);
  }

  async play() {
    if (!this.buffer || !this.clock || this.clock.isPlaying()) return;
    if (this.context.state === 'suspended') await this.context.resume();
    if (this.clock.remaining(this.context.currentTime) <= 0.05) this.clock.seek(0, this.context.currentTime);

    const source = this.context.createBufferSource({ pitchCorrection: true });
    source.buffer = this.buffer;
    const { detune, playbackRate } = engineParams(this.keyShift, this.tempo);
    source.detune.value = detune;
    source.playbackRate.value = playbackRate;
    source.connect(this.context.destination);
    source.onended = () => {
      // Fires for stop() too; only report a natural end.
      if (this.source === source) {
        this.source = null;
        this.clock?.pause(this.context.currentTime);
        this.clock?.seek(this.duration, this.context.currentTime);
        this.onEnded?.();
      }
    };
    source.start(this.context.currentTime, this.clock.position(this.context.currentTime));
    this.source = source;
    this.clock.play(this.context.currentTime);
  }

  pause() {
    if (!this.clock?.isPlaying()) return;
    this.clock.pause(this.context.currentTime);
    this.stopSource();
  }

  stop() {
    this.stopSource();
    this.clock?.pause(this.context.currentTime);
    this.clock?.seek(0, this.context.currentTime);
  }

  async seek(seconds: number) {
    if (!this.clock) return;
    const wasPlaying = this.clock.isPlaying();
    this.pause();
    this.clock.seek(seconds, this.context.currentTime);
    if (wasPlaying) await this.play();
  }

  setKey(semitones: number) {
    this.keyShift = clampKey(semitones);
    if (this.source) this.source.detune.value = engineParams(this.keyShift, this.tempo).detune;
  }

  setTempo(tempo: number) {
    this.tempo = clampTempo(tempo);
    this.clock?.setTempo(this.tempo, this.context.currentTime);
    if (this.source) this.source.playbackRate.value = this.tempo;
  }

  unload() {
    this.stop();
    this.buffer = null;
    this.clock = null;
  }

  private stopSource() {
    const source = this.source;
    this.source = null; // mark as intentional so onended doesn't report "song finished"
    if (source) {
      try {
        source.stop();
      } catch {
        // already stopped
      }
      source.disconnect();
    }
  }
}
