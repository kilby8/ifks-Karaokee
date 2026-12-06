import { loadKeyPreferences, markTrackSung, saveKeyPreference } from '../db/database';
import { completeTurn, createRotation, KeySettings, Performance, RotationState, singerKey } from './rotation';

/** Starts tonight's rotation with every singer's remembered keys loaded from the database. */
export function startShow(): RotationState {
  return createRotation(loadKeyPreferences());
}

/**
 * Finishes the current turn: advances the rotation, records the play and the
 * singer in the song history, and saves the key/tempo they used.
 */
export function finishTurn(
  state: RotationState,
  usedSettings?: Partial<KeySettings>
): { state: RotationState; performance: Performance | null } {
  const result = completeTurn(state, usedSettings);
  const p = result.performance;
  if (p) {
    markTrackSung(p.trackId, p.singerName, p.at);
    saveKeyPreference(singerKey(p.singerName), p.trackId, p.settings.keyShift, p.settings.tempo);
  }
  return result;
}
