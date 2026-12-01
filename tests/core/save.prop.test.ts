import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { BACKDROP_KEYS } from '../../src/core/backdrop';
import { MAX_HISTORY, defaultGameState, persistedOf, type GameState } from '../../src/core/game-state';
import {
  CORRUPT_SUFFIX,
  MAX_SAVE_BYTES,
  SAVE_KEY,
  SAVE_VERSION,
  bindAutosave,
  decodeSave,
  encodeSave,
  loadSave,
  type KeyValueStorage,
} from '../../src/core/save';
import { createStore } from '../../src/core/store';
import { arbGameState } from '../support/arb-state';
import { fcOpts } from '../support/fc';

class MemStorage implements KeyValueStorage {
  data = new Map<string, string>();
  failWrites = false;
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (this.failWrites) throw new Error('QuotaExceededError');
    this.data.set(k, v);
  }
}
const silent = () => {
  const warnings: string[] = [];
  return { warnings, warn: (m: string) => void warnings.push(m) };
};
/** Manual timers: `run()` fires everything pending. */
function manualTimers() {
  let next = 1;
  const pending = new Map<number, () => void>();
  return {
    set: (fn: () => void) => {
      const id = next++;
      pending.set(id, fn);
      return id;
    },
    clear: (h: unknown) => void pending.delete(h as number),
    run: () => {
      const fns = [...pending.values()];
      pending.clear();
      fns.forEach((f) => f());
    },
    get size() {
      return pending.size;
    },
  };
}

describe('save', () => {
  it('Property 45: decode(encode(s)) equals the persisted projection', () => {
    fc.assert(
      fc.property(arbGameState, fc.integer({ min: 0, max: 2 ** 40 }), (s, t) => {
        const res = decodeSave(encodeSave(s, t));
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        expect(res.value.savedAt).toBe(t);
        expect(res.value.state).toEqual(persistedOf(s));
      }),
      fcOpts,
    );
  });

  it('Property 46: decodeSave never throws and any success has a valid backdrop', () => {
    const jsonish = fc.oneof(
      fc.string(),
      fc.json(),
      fc.anything().map((v) => {
        try {
          return JSON.stringify({ version: SAVE_VERSION, savedAt: 1, state: v }) ?? '';
        } catch {
          return '';
        }
      }),
    );
    fc.assert(
      fc.property(jsonish, (raw) => {
        const res = decodeSave(raw);
        if (res.ok) expect(BACKDROP_KEYS).toContain(res.value.state.scene.backdrop);
      }),
      fcOpts,
    );
  });

  it('invalid fields fall back to defaults field by field (Core Req 9.2)', () => {
    const raw = JSON.stringify({
      version: SAVE_VERSION,
      savedAt: 5,
      state: {
        session: { cwd: 'relative/path', history: Array.from({ length: 250 }, (_, i) => `cmd${i}`) },
        settings: { skipPost: 'yes', viewMode: 'perspective' },
        scene: { backdrop: '../../evil.png' },
        flags: { 'core:checkpoint': 'desktop', 'BAD KEY': 1 },
        game: { judgements: { tags: { 'file-a': 'evidence', 'file-b': 'delete-me' }, pins: { 'a b': 'x' } } },
      },
    });
    const res = decodeSave(raw);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const d = defaultGameState();
    expect(res.value.state.session.cwd).toBe(d.session.cwd);
    expect(res.value.state.session.history).toHaveLength(MAX_HISTORY);
    expect(res.value.state.session.history.at(-1)).toBe('cmd249');
    expect(res.value.state.settings).toEqual(d.settings);
    expect(res.value.state.scene.backdrop).toBe('l10-none');
    expect(res.value.state.flags).toEqual({ 'core:checkpoint': 'desktop' });
    expect(res.value.state.game.judgements.tags).toEqual({ 'file-a': 'evidence' });
    expect(res.value.state.game.judgements.pins).toEqual({});
  });

  it('migrates a v2 save (no game slice) to the default game state', () => {
    const v2 = JSON.stringify({ version: 2, savedAt: 1, state: { flags: { 'core:checkpoint': 'desktop' } } });
    const res = decodeSave(v2);
    expect(res.ok && res.value.version).toBe(SAVE_VERSION);
    expect(res.ok && res.value.state.game).toEqual(defaultGameState().game);
  });

  it('refuses non-JSON, too large and newer saves (Core Req 9.3)', () => {
    expect(decodeSave('{nope').ok).toBe(false);
    expect(decodeSave('x'.repeat(MAX_SAVE_BYTES + 1))).toMatchObject({ ok: false, error: { code: 'too-large' } });
    // Multi-byte characters count as UTF-8 bytes, not UTF-16 units.
    const wide = JSON.stringify({ version: SAVE_VERSION, pad: 'é'.repeat(MAX_SAVE_BYTES / 2 + 10) });
    expect(decodeSave(wide)).toMatchObject({ ok: false, error: { code: 'too-large' } });
    expect(decodeSave(JSON.stringify({ version: SAVE_VERSION + 1 }))).toMatchObject({ ok: false, error: { code: 'newer-version' } });
    expect(decodeSave('[]')).toMatchObject({ ok: false, error: { code: 'not-object' } });
  });

  it('loadSave copies a bad save to the corrupt key and warns', () => {
    const storage = new MemStorage();
    const log = silent();
    storage.setItem(SAVE_KEY, '{broken');
    expect(loadSave(storage, SAVE_KEY, log)).toBeNull();
    expect(storage.getItem(SAVE_KEY + CORRUPT_SUFFIX)).toBe('{broken');
    expect(log.warnings).toHaveLength(1);
    expect(loadSave(null, SAVE_KEY, log)).toBeNull();
    expect(loadSave(new MemStorage(), SAVE_KEY, log)).toBeNull();
  });

  it('autosave writes after a debounced persisted change, and not for host-only changes', () => {
    const storage = new MemStorage();
    const timers = manualTimers();
    const store = createStore<GameState>(defaultGameState());
    const save = bindAutosave(store, storage, { key: SAVE_KEY, now: () => 42, timers, log: silent() });
    store.update((s) => ({ ...s, host: { ready: true, packagesFailed: [] } }));
    expect(timers.size).toBe(0);
    store.update((s) => ({ ...s, flags: { 'core:checkpoint': 'a' } }));
    store.update((s) => ({ ...s, flags: { 'core:checkpoint': 'b' } }));
    expect(timers.size).toBe(1);
    timers.run();
    const res = decodeSave(storage.getItem(SAVE_KEY)!);
    expect(res.ok && res.value.state.flags).toEqual({ 'core:checkpoint': 'b' });
    expect(res.ok && res.value.savedAt).toBe(42);
    store.update((s) => ({ ...s, flags: {} }));
    save.flush();
    expect(timers.size).toBe(0);
    save.dispose();
  });

  it('autosave turns itself off when a write fails (Core Req 9.5)', () => {
    const storage = new MemStorage();
    storage.failWrites = true;
    const timers = manualTimers();
    const log = silent();
    const store = createStore<GameState>(defaultGameState());
    const save = bindAutosave(store, storage, { key: SAVE_KEY, now: () => 0, timers, log });
    store.update((s) => ({ ...s, flags: { 'core:x': 1 } }));
    timers.run();
    expect(save.enabled).toBe(false);
    expect(log.warnings).toHaveLength(1);
    store.update((s) => ({ ...s, flags: { 'core:x': 2 } }));
    expect(timers.size).toBe(0);
    const off = bindAutosave(store, null, { key: SAVE_KEY, now: () => 0, timers, log });
    expect(off.enabled).toBe(false);
  });
});
