import backdropUrl from '../assets/background/monitor_level_10_light.png?url';
import { createGameBridge, installGameBridge } from './bridge/game-bridge';
import { whenDesktopReady } from './bridge/host';
import { createBus } from './core/bus';
import type { SeraEvents } from './core/events';
import { defaultGameState, withPersisted, type GameState } from './core/game-state';
import { SAVE_KEY, bindAutosave, loadSave, type KeyValueStorage } from './core/save';
import { createStore } from './core/store';
import { STORY } from './game/stage2/story';
import { mountScene } from './scene/scene';
import './styles/main.css';

/** localStorage, or null when the browser refuses it (private mode, disabled storage). */
function safeStorage(): KeyValueStorage | null {
  try {
    const s = window.localStorage;
    const probe = 'webxorcism:probe';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

const log = { warn: (message: string, detail?: unknown) => console.warn(message, detail ?? '') };
const storage = safeStorage();
const saved = loadSave(storage, SAVE_KEY, log);
const initial: GameState = saved ? withPersisted(defaultGameState(), saved.state) : defaultGameState();

// State is always deep-frozen: sys.game hands slices to code in another realm, which must not mutate them.
const store = createStore<GameState>(initial, { freeze: true });
const bus = createBus<SeraEvents>();
const autosave = bindAutosave(store, storage, {
  key: SAVE_KEY,
  now: () => Date.now(),
  timers: { set: (fn, ms) => window.setTimeout(fn, ms), clear: (h) => window.clearTimeout(h as number) },
  log,
});
window.addEventListener('pagehide', () => autosave.flush());

const bridge = createGameBridge({ store, bus, now: () => Date.now(), examiner: STORY.examiner });

// M1: show the vendored Windows 98 desktop inside the monitor screen.
const scene = mountScene({
  backdropUrl,
  desktopUrl: `${import.meta.env.BASE_URL}desktop/index.html`,
});

whenDesktopReady(scene.osFrame, (sys) => {
  installGameBridge(sys, bridge);
  const failed = Array.isArray(sys.errors)
    ? (sys.errors as { module?: unknown }[]).map((e) => String(e.module ?? '')).filter(Boolean)
    : [];
  store.update((s) => ({ ...s, host: { ready: true, packagesFailed: failed } }));
  bus.emit('host:ready', { packagesFailed: failed });
});
