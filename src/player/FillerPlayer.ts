import { AudioBufferSourceNode, AudioContext, GainNode } from 'react-native-audio-api';
import { files } from '../platform/files';
import type { FolderEntry } from '../platform/files.types';
import { FillerQueue, fillerTracks } from './fillerPlaylist';

const FADE_SECONDS = 2;

/**
 * Background music between singers. Plays a shuffled folder of songs on its
 * own audio context, and fades out when a karaoke song starts.
 */
export class FillerPlayer {
  private context = new AudioContext();
  private gain: GainNode;
  private source: AudioBufferSourceNode | null = null;
  private queue = new FillerQueue<FolderEntry>([]);
  private volume = 0.6;
  private playing = false;
  private loadToken = 0;
  current: string | null = null;
  onChange: (() => void) | null = null;
  onError: ((message: string) => void) | null = null;

  constructor() {
    this.gain = this.context.createGain();
    this.gain.gain.value = this.volume;
    this.gain.connect(this.context.destination);
  }

  get isPlaying() {
    return this.playing;
  }

  get trackCount() {
    return this.queue.size;
  }

  /** Loads the songs in a folder (and its subfolders, one level down). */
  async setFolder(folderUri: string) {
    const entries = await files.listFolder(folderUri);
    const nested = await Promise.all(
      entries.filter((e) => e.isFolder).map((e) => files.listFolder(e.uri).catch(() => [] as FolderEntry[]))
    );
    this.queue = new FillerQueue(fillerTracks([...entries, ...nested.flat()]));
    this.onChange?.();
    return this.queue.size;
  }

  setVolume(volume: number) {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.playing) this.gain.gain.setValueAtTime(this.volume, this.context.currentTime);
    this.onChange?.();
  }

  get level() {
    return this.volume;
  }

  async play() {
    if (this.playing || !this.queue.size) return;
    this.playing = true;
    if (this.context.state === 'suspended') await this.context.resume();
    const now = this.context.currentTime;
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setValueAtTime(0, now);
    this.gain.gain.linearRampToValueAtTime(this.volume, now + FADE_SECONDS);
    await this.playNext();
  }

  /** Fades out over two seconds, then stops. */
  async fadeOut() {
    if (!this.playing) return;
    this.playing = false;
    this.loadToken++;
    const now = this.context.currentTime;
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setValueAtTime(this.gain.gain.value, now);
    this.gain.gain.linearRampToValueAtTime(0, now + FADE_SECONDS);
    const source = this.source;
    this.source = null;
    this.current = null;
    this.onChange?.();
    await new Promise((r) => setTimeout(r, FADE_SECONDS * 1000));
    this.stopSource(source);
  }

  /** Skips to another song. */
  async skip() {
    if (!this.playing) return;
    this.stopSource(this.source);
    this.source = null;
    await this.playNext();
  }

  private async playNext() {
    const token = ++this.loadToken;
    for (let attempt = 0; attempt < Math.min(5, this.queue.size); attempt++) {
      const track = this.queue.next();
      if (!track) return;
      try {
        const bytes = await files.readBytes(track.uri);
        const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        const buffer = await this.context.decodeAudioData(data);
        if (token !== this.loadToken || !this.playing) return; // faded out or skipped meanwhile
        const source = this.context.createBufferSource();
        source.buffer = buffer;
        source.connect(this.gain);
        source.onended = () => {
          if (this.source === source && this.playing) {
            this.source = null;
            this.playNext();
          }
        };
        source.start(this.context.currentTime);
        this.source = source;
        this.current = track.name;
        this.onChange?.();
        return;
      } catch {
        // Unreadable file: try another one.
      }
    }
    this.playing = false;
    this.onError?.('Could not play any song in the filler folder.');
    this.onChange?.();
  }

  private stopSource(source: AudioBufferSourceNode | null) {
    if (!source) return;
    try {
      source.stop();
    } catch {
      // already stopped
    }
    source.disconnect();
  }
}
