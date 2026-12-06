import { getSetting, loadKeyPreferences, markTrackSung, saveKeyPreference, setSetting } from '../db/database';
import {
  completeTurn,
  createRotation,
  KeySettings,
  Performance,
  restoreRotation,
  RotationState,
  serializeRotation,
  singerKey,
} from './rotation';

const SHOW_KEY = 'show.rotation';

/**
 * Picks up tonight's show where it left off (if the app was closed), with every
 * singer's remembered keys loaded from the database.
 */
export function startShow(): RotationState {
  const preferences = loadKeyPreferences();
  return restoreRotation(getSetting(SHOW_KEY), preferences) ?? createRotation(preferences);
}

/** Saves the rotation so closing the app mid-show loses nothing. */
export function saveShow(state: RotationState) {
  setSetting(SHOW_KEY, serializeRotation(state));
}

/** Clears the rotation for a new night. Song history and remembered keys stay. */
export function newSession(): RotationState {
  const fresh = createRotation(loadKeyPreferences());
  saveShow(fresh);
  return fresh;
}

/**
 * Finishes the current turn: advances the rotation, records the play and the
 * singer in the song history, and saves the key/tempo they used.
 */
export function finishTurn(
  state: RotationState,
  usedSettings?: Partial<KeySettings>,
  requestId?: string
): { state: RotationState; performance: Performance | null } {
  const result = completeTurn(state, usedSettings, Date.now(), requestId);
  const p = result.performance;
  if (p) {
    markTrackSung(p.trackId, p.singerName, p.at);
    saveKeyPreference(singerKey(p.singerName), p.trackId, p.settings.keyShift, p.settings.tempo);
  }
  return result;
}
