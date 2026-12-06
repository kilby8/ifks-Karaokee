/**
 * Singer rotation for a live show. Pure functions over an immutable state, so
 * the same logic runs in any UI (tablet, desktop) and is easy to test.
 *
 * Fairness rules:
 * - Everyone sings once per round, in rotation order.
 * - A new singer joins at the end of the current round (just before whoever is
 *   up next round), never ahead of people already waiting.
 * - A singer with nothing queued is skipped but keeps their place.
 */

export type KeySettings = {
  /** Semitones, e.g. -2 = two half-steps down. */
  keyShift: number;
  /** Speed multiplier, 1 = original tempo. */
  tempo: number;
};

export type SongRequest = {
  requestId: string;
  trackId: string;
  settings: KeySettings;
};

export type Singer = {
  id: string;
  name: string;
  queue: SongRequest[];
  /** Number of songs performed tonight. */
  sungCount: number;
};

export type Performance = {
  singerId: string;
  singerName: string;
  trackId: string;
  settings: KeySettings;
  at: number;
};

export type RotationState = {
  /** Singers in rotation order. */
  singers: Singer[];
  /** Index into `singers` of whoever is up next. */
  nextIndex: number;
  history: Performance[];
  /** Remembered key/tempo per singer + song, keyed by `preferenceKey()`. */
  preferences: Record<string, KeySettings>;
};

export const DEFAULT_SETTINGS: KeySettings = { keyShift: 0, tempo: 1 };

let idCounter = 0;
const newId = (prefix: string) => `${prefix}_${Date.now().toString(36)}_${(idCounter += 1)}`;

export function createRotation(preferences: Record<string, KeySettings> = {}): RotationState {
  return { singers: [], nextIndex: 0, history: [], preferences };
}

/** Singer names are matched without case or extra spaces, so "mike " = "Mike". */
export function singerKey(name: string) {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function preferenceKey(singerName: string, trackId: string) {
  return `${singerKey(singerName)}|${trackId}`;
}

export function findSinger(state: RotationState, name: string): Singer | undefined {
  const key = singerKey(name);
  return state.singers.find((s) => singerKey(s.name) === key);
}

export function addSinger(state: RotationState, name: string): RotationState {
  const trimmed = name.trim().replace(/\s+/g, ' ');
  if (!trimmed) throw new Error('Singer name is required');
  if (findSinger(state, trimmed)) return state;
  const singer: Singer = { id: newId('singer'), name: trimmed, queue: [], sungCount: 0 };
  if (!state.singers.length) return { ...state, singers: [singer], nextIndex: 0 };
  // Insert just before the next-up singer = the end of the current round.
  // When the round starts at index 0, that is the end of the list.
  const singers = [...state.singers];
  if (state.nextIndex === 0) {
    singers.push(singer);
    return { ...state, singers };
  }
  singers.splice(state.nextIndex, 0, singer);
  return { ...state, singers, nextIndex: state.nextIndex + 1 };
}

export function removeSinger(state: RotationState, singerId: string): RotationState {
  const index = state.singers.findIndex((s) => s.id === singerId);
  if (index < 0) return state;
  const singers = state.singers.filter((s) => s.id !== singerId);
  let nextIndex = index < state.nextIndex ? state.nextIndex - 1 : state.nextIndex;
  if (nextIndex >= singers.length) nextIndex = 0;
  return { ...state, singers, nextIndex };
}

/** Moves a singer to a new position in the rotation (KJ drag and drop). */
export function moveSinger(state: RotationState, singerId: string, toIndex: number): RotationState {
  const from = state.singers.findIndex((s) => s.id === singerId);
  if (from < 0) return state;
  const nextUpId = state.singers[state.nextIndex]?.id;
  const singers = [...state.singers];
  const [singer] = singers.splice(from, 1);
  singers.splice(Math.max(0, Math.min(toIndex, singers.length)), 0, singer);
  const nextIndex = Math.max(0, singers.findIndex((s) => s.id === nextUpId));
  return { ...state, singers, nextIndex };
}

/**
 * Adds a song to a singer's queue (adding the singer if new). Key and tempo
 * default to what this singer used last time for this song.
 */
export function requestSong(
  state: RotationState,
  singerName: string,
  trackId: string,
  settings?: Partial<KeySettings>
): RotationState {
  let next = findSinger(state, singerName) ? state : addSinger(state, singerName);
  const singer = findSinger(next, singerName)!;
  const remembered = next.preferences[preferenceKey(singer.name, trackId)] || DEFAULT_SETTINGS;
  const request: SongRequest = {
    requestId: newId('req'),
    trackId,
    settings: { ...remembered, ...settings },
  };
  next = {
    ...next,
    singers: next.singers.map((s) => (s.id === singer.id ? { ...s, queue: [...s.queue, request] } : s)),
  };
  return next;
}

export function removeRequest(state: RotationState, requestId: string): RotationState {
  return {
    ...state,
    singers: state.singers.map((s) => ({ ...s, queue: s.queue.filter((r) => r.requestId !== requestId) })),
  };
}

export function updateRequestSettings(
  state: RotationState,
  requestId: string,
  settings: Partial<KeySettings>
): RotationState {
  return {
    ...state,
    singers: state.singers.map((s) => ({
      ...s,
      queue: s.queue.map((r) => (r.requestId === requestId ? { ...r, settings: { ...r.settings, ...settings } } : r)),
    })),
  };
}

/** The next `count` singers with a song ready, in order, starting with who is up now. */
export function upcoming(state: RotationState, count = 5): { singer: Singer; request: SongRequest }[] {
  const result: { singer: Singer; request: SongRequest }[] = [];
  const n = state.singers.length;
  if (!n) return result;
  // Walk rounds; a singer's k-th queued song comes up in their k-th turn.
  const maxQueue = Math.max(0, ...state.singers.map((s) => s.queue.length));
  for (let round = 0; round < maxQueue && result.length < count; round += 1) {
    for (let i = 0; i < n && result.length < count; i += 1) {
      const singer = state.singers[(state.nextIndex + i) % n];
      const request = singer.queue[round];
      if (request) result.push({ singer, request });
    }
  }
  return result;
}

export function nextUp(state: RotationState) {
  return upcoming(state, 1)[0] || null;
}

/**
 * Records that the next-up singer performed (with the settings actually used)
 * and advances the rotation past them. Their key/tempo is remembered for next time.
 */
export function completeTurn(
  state: RotationState,
  usedSettings?: Partial<KeySettings>,
  at = Date.now()
): { state: RotationState; performance: Performance | null } {
  const up = nextUp(state);
  if (!up) return { state, performance: null };
  const settings = { ...up.request.settings, ...usedSettings };
  const index = state.singers.findIndex((s) => s.id === up.singer.id);
  const singers = state.singers.map((s) =>
    s.id === up.singer.id ? { ...s, queue: s.queue.slice(1), sungCount: s.sungCount + 1 } : s
  );
  const performance: Performance = {
    singerId: up.singer.id,
    singerName: up.singer.name,
    trackId: up.request.trackId,
    settings,
    at,
  };
  return {
    performance,
    state: {
      ...state,
      singers,
      nextIndex: (index + 1) % singers.length,
      history: [...state.history, performance],
      preferences: { ...state.preferences, [preferenceKey(up.singer.name, up.request.trackId)]: settings },
    },
  };
}

/** Skips whoever is up (no-show) without recording a performance; their song stays queued. */
export function skipTurn(state: RotationState): RotationState {
  const up = nextUp(state);
  if (!up) return state;
  const index = state.singers.findIndex((s) => s.id === up.singer.id);
  return { ...state, nextIndex: (index + 1) % state.singers.length };
}
