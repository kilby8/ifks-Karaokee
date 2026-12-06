/** Key and tempo limits a KJ actually uses; wider ranges sound bad on most tracks. */
export const MIN_KEY = -6;
export const MAX_KEY = 6;
export const MIN_TEMPO = 0.7;
export const MAX_TEMPO = 1.3;
export const TEMPO_STEP = 0.05;

const round2 = (n: number) => Math.round(n * 100) / 100;

export function clampKey(semitones: number): number {
  return Math.max(MIN_KEY, Math.min(MAX_KEY, Math.round(semitones)));
}

export function clampTempo(tempo: number): number {
  return round2(Math.max(MIN_TEMPO, Math.min(MAX_TEMPO, tempo)));
}

/**
 * Audio engine settings. With pitch correction on, the engine time-stretches
 * by `playbackRate` (speed only) and shifts pitch by `detune` cents, so key
 * and tempo are fully independent.
 */
export function engineParams(keyShift: number, tempo: number): { detune: number; playbackRate: number } {
  return { detune: clampKey(keyShift) * 100, playbackRate: clampTempo(tempo) };
}

export function formatKey(semitones: number): string {
  if (semitones === 0) return 'Key 0';
  return `Key ${semitones > 0 ? '+' : '−'}${Math.abs(semitones)}`;
}

export function formatTempo(tempo: number): string {
  const percent = Math.round((tempo - 1) * 100);
  return percent === 0 ? 'Tempo 100%' : `Tempo ${percent > 0 ? '+' : '−'}${Math.abs(percent)}%`;
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
