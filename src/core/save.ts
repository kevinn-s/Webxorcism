/**
 * Save data (Core design Component 13, Core Req 9).
 *
 * Version history:
 * - v2: session, settings, scene, flags (core design; never shipped).
 * - v3: adds `game` (webxorcism-stage2 objective, hint, judgement and discovery state). A v2 save decodes with
 *   the default `game`.
 * - v4: adds `simLog`, the sim actions that changed the simulated system. The sim itself is rebuilt from the
 *   story seed plus this log (Core Req 14.4). Older saves decode with an empty log.
 *
 * `decodeSave` is pure and total. `loadSave` and `bindAutosave` are the only parts that touch a Storage, which
 * is passed in, so this module stays DOM-free.
 */
import type { Unsubscribe } from './bus';
import { decodePersisted, isObj, persistedOf, type GameState, type PersistedState } from './game-state';
import type { Result } from './result';
import type { Store } from './store';

export const SAVE_KEY = 'webxorcism:save';
export const STAGE_SAVE_KEY = 'webxorcism-stage:save';
export const CORRUPT_SUFFIX = ':corrupt';
export const SAVE_VERSION = 4;
export const MAX_SAVE_BYTES = 1024 * 1024;
export const AUTOSAVE_DEBOUNCE_MS = 500;

export interface SaveData {
  readonly version: number;
  readonly savedAt: number;
  readonly state: PersistedState;
}

export type SaveError =
  | { code: 'too-large'; bytes: number }
  | { code: 'not-json' }
  | { code: 'not-object' }
  | { code: 'bad-version'; version: unknown }
  | { code: 'newer-version'; version: number };

export type { Result } from './result';

/** The part of the Web Storage API the save needs. Declared here so the core stays DOM-free. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function encodeSave(state: GameState, now: number): string {
  const data: SaveData = { version: SAVE_VERSION, savedAt: now, state: persistedOf(state) };
  return JSON.stringify(data);
}

/** UTF-8 byte length without TextEncoder, so it works in any runtime. */
function utf8Bytes(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      n += 4;
      i++;
    } else n += 3;
  }
  return n;
}

export function decodeSave(raw: string): Result<SaveData, SaveError> {
  if (typeof raw !== 'string') return { ok: false, error: { code: 'not-json' } };
  // Cheap pre-check before counting bytes: every UTF-16 unit is at least one byte.
  if (raw.length > MAX_SAVE_BYTES) return { ok: false, error: { code: 'too-large', bytes: raw.length } };
  const bytes = utf8Bytes(raw);
  if (bytes > MAX_SAVE_BYTES) return { ok: false, error: { code: 'too-large', bytes } };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: { code: 'not-json' } };
  }
  return migrate(parsed);
}

export function migrate(data: unknown): Result<SaveData, SaveError> {
  if (!isObj(data)) return { ok: false, error: { code: 'not-object' } };
  const v = data.version;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 2) return { ok: false, error: { code: 'bad-version', version: v } };
  if (v > SAVE_VERSION) return { ok: false, error: { code: 'newer-version', version: v } };
  const savedAt = typeof data.savedAt === 'number' && Number.isFinite(data.savedAt) ? data.savedAt : 0;
  // v2 has no `game`; decodePersisted fills the default for any missing or invalid field.
  return { ok: true, value: { version: SAVE_VERSION, savedAt, state: decodePersisted(data.state) } };
}

export interface SaveLogger {
  warn(message: string, detail?: unknown): void;
}

/**
 * Read the save. A missing save gives null. A bad save gives null, its raw value is copied to
 * `<key>:corrupt`, and a warning is logged (Core Req 9.3). Storage errors give null and a warning.
 */
export function loadSave(storage: KeyValueStorage | null, key: string, log: SaveLogger): SaveData | null {
  if (!storage) return null;
  let raw: string | null;
  try {
    raw = storage.getItem(key);
  } catch (e) {
    log.warn('Save could not be read; starting from defaults.', e);
    return null;
  }
  if (raw === null) return null;
  const res = decodeSave(raw);
  if (res.ok) return res.value;
  try {
    storage.setItem(key + CORRUPT_SUFFIX, raw.length > MAX_SAVE_BYTES ? raw.slice(0, MAX_SAVE_BYTES) : raw);
  } catch {
    // The copy is best effort; the warning below still names the problem.
  }
  log.warn(`Save ignored (${res.error.code}); starting from defaults. The raw value is in ${key}${CORRUPT_SUFFIX}.`);
  return null;
}

export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export interface AutosaveHandle {
  /** Write now if a change is pending. */
  flush(): void;
  /** False once a write failed (storage unavailable or full); autosave is then off (Core Req 9.5). */
  readonly enabled: boolean;
  dispose: Unsubscribe;
}

/** Save after each persisted change, debounced. Only `session`, `settings`, `scene`, `flags` and `game` count. */
export function bindAutosave(
  store: Store<GameState>,
  storage: KeyValueStorage | null,
  opts: { key: string; now: () => number; timers: Timers; log: SaveLogger; debounceMs?: number },
): AutosaveHandle {
  let enabled = storage !== null;
  let pending: unknown = null;
  const debounce = opts.debounceMs ?? AUTOSAVE_DEBOUNCE_MS;
  if (!storage) opts.log.warn('localStorage is unavailable; autosave is off.');

  const write = () => {
    pending = null;
    if (!enabled || !storage) return;
    try {
      storage.setItem(opts.key, encodeSave(store.getState(), opts.now()));
    } catch (e) {
      enabled = false;
      opts.log.warn('Saving failed (storage unavailable or full); autosave is off.', e);
    }
  };

  const off = store.subscribe((next, prev) => {
    if (!enabled) return;
    const changed =
      next.session !== prev.session ||
      next.settings !== prev.settings ||
      next.scene !== prev.scene ||
      next.flags !== prev.flags ||
      next.game !== prev.game ||
      next.simLog !== prev.simLog;
    if (!changed) return;
    if (pending !== null) opts.timers.clear(pending);
    pending = opts.timers.set(write, debounce);
  });

  return {
    flush() {
      if (pending === null) return;
      opts.timers.clear(pending);
      write();
    },
    get enabled() {
      return enabled;
    },
    dispose() {
      off();
      if (pending !== null) opts.timers.clear(pending);
      pending = null;
    },
  };
}
