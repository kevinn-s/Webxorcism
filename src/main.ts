import backdropUrl from '../assets/background/monitor_level_10_light.png?url';
import { applyCheckpointToDesktop, type DesktopLike } from './bridge/checkpoint-desktop';
import { createGameBridge, installGameBridge } from './bridge/game-bridge';
import { whenDesktopReady } from './bridge/host';
import { createBus } from './core/bus';
import { applyCheckpoint, resolveCheckpoint } from './core/checkpoint';
import type { SeraEvents } from './core/events';
import { defaultGameState, withPersisted, type GameState } from './core/game-state';
import { bindObjectives } from './core/objectives/bind';
import { bindAutosave, loadSave, type KeyValueStorage } from './core/save';
import { createSimKernel, hydrateSim } from './core/sim/kernel';
import { createStore } from './core/store';
import { CHECKPOINTS } from './game/checkpoints';
import { OBJECTIVES } from './game/stage2/objectives';
import { STAGE2_RULES } from './game/stage2/rules';
import { seedStage2Sim } from './game/stage2/sim-seed';
import { STORY } from './game/stage2/story';
import { mountScene } from './scene/scene';
import { deleteIndexedDb, planBoot, showStageError, VOLUME_DB } from './scene/stage';
import './styles/main.css';

/** localStorage, or null when the browser refuses it (private mode, disabled storage). */
function safeStorage(): (KeyValueStorage & { removeItem(key: string): void }) | null {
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

/** Stage jumps work in development builds only (Core Req 13.5, rule 5). */
const STAGES_ENABLED = import.meta.env.DEV || import.meta.env.VITE_ENABLE_STAGES === '1';

async function boot(): Promise<void> {
  const log = { warn: (message: string, detail?: unknown) => console.warn(message, detail ?? '') };
  const storage = safeStorage();

  const plan = await planBoot({
    search: window.location.search,
    enabled: STAGES_ENABLED,
    list: CHECKPOINTS,
    storage,
    deleteDatabase: (name) => deleteIndexedDb(name),
  });
  if (!plan.ok) {
    showStageError(plan.error, CHECKPOINTS);
    return;
  }
  const { stage, checkpoint, saveKey, volumeDb } = plan.value;

  // The story seed regenerates the sim; a save or checkpoint adds only the actions applied to it (Core Req 14.4, 14.6).
  const baseline = seedStage2Sim();
  let initial: GameState = { ...defaultGameState(), sim: baseline };
  if (checkpoint) initial = applyCheckpoint(initial, checkpoint, { baseline, rules: STAGE2_RULES });
  else {
    const saved = loadSave(storage, saveKey, log);
    if (saved) initial = hydrateSim(withPersisted(initial, saved.state), baseline, STAGE2_RULES);
  }

  // State is always deep-frozen: sys.game hands slices to code in another realm, which must not mutate them.
  const store = createStore<GameState>(initial, { freeze: true });
  const bus = createBus<SeraEvents>();
  const autosave = bindAutosave(store, storage, {
    key: saveKey,
    now: () => Date.now(),
    timers: { set: (fn, ms) => window.setTimeout(fn, ms), clear: (h) => window.clearTimeout(h as number) },
    log,
  });
  window.addEventListener('pagehide', () => autosave.flush());

  const bridge = createGameBridge({ store, bus, now: () => Date.now(), examiner: STORY.examiner });
  const sim = createSimKernel({ store, bus, rules: STAGE2_RULES });
  // Objectives progress from game state alone: after every update the engine latches finished items and moves on.
  bindObjectives(store, OBJECTIVES, CHECKPOINTS, { onError: (itemId, e) => console.warn(`Objective item ${itemId} failed`, e) });

  // Test hook for stage scenarios (rule 6). It never exists outside stage mode.
  const hook = stage
    ? {
      store,
      bus,
      sim,
      applied: null as null | { id: string; problems: string[] },
      checkpoints: { list: CHECKPOINTS, resolve: (id: string) => resolveCheckpoint(CHECKPOINTS, id) },
    }
    : null;
  if (hook) Object.defineProperty(window, '__webxorcism', { value: hook, configurable: true });

  const desktopUrl = new URL(`${import.meta.env.BASE_URL}desktop/index.html`, window.location.href);
  if (volumeDb !== VOLUME_DB) desktopUrl.searchParams.set('db', volumeDb);
  const scene = mountScene({ backdropUrl, desktopUrl: desktopUrl.pathname + desktopUrl.search });

  whenDesktopReady(scene.osFrame, (sys) => {
    installGameBridge(sys, bridge);
    const failed = Array.isArray(sys.errors)
      ? (sys.errors as { module?: unknown }[]).map((e) => String(e.module ?? '')).filter(Boolean)
      : [];
    store.update((s) => ({ ...s, host: { ready: true, packagesFailed: failed } }));
    bus.emit('host:ready', { packagesFailed: failed });
    if (checkpoint) {
      void applyCheckpointToDesktop(sys as unknown as DesktopLike, checkpoint).then((problems) => {
        if (problems.length) console.warn(`Checkpoint ${checkpoint.id} applied with problems:`, problems);
        if (hook) hook.applied = { id: checkpoint.id, problems };
        bus.emit('checkpoint:applied', { id: checkpoint.id, problems });
      });
    }
  });
}

void boot();
