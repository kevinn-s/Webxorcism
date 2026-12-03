/**
 * Running the boot loop on the live game. `bootStep` (pure) decides; this module feeds it keys and the clock, turns
 * its effects into sim actions (power, LAN, boot), keeps the attempt count in the save, and tells the screen what to
 * draw. It touches neither the DOM nor the desktop.
 *
 * It is active only after Stage 1 (`stage1:complete`) and until the machine has booted: the end of the haunting, or a
 * jump to `s2-isolate`, starts it on the dark screen; a Safe Mode boot ends it.
 */
import { BOOT_KEYS, DEFAULT_BOOT_CONFIG, bootStep, initialBootState, type BootConfig, type BootEffect, type BootEvent, type BootState } from '../../core/boot';
import type { GameState } from '../../core/game-state';
import type { SimKernel } from '../../core/sim/kernel';
import type { Store } from '../../core/store';

/** The save flag that holds the attempt count, so a reload in the middle of the loop keeps F8 working. */
export const BOOT_ATTEMPT_FLAG = 'stage2:boot-attempt';
export const BOOT_TICK_MS = 100;

/** The keys the boot screens use. Every other key is swallowed while a boot screen is up. */
export const BOOT_KEY_SET: ReadonlySet<string> = new Set([BOOT_KEYS.power, BOOT_KEYS.power.toUpperCase(), BOOT_KEYS.lan, BOOT_KEYS.lan.toUpperCase(), BOOT_KEYS.f8, BOOT_KEYS.up, BOOT_KEYS.down, BOOT_KEYS.choose]);

export interface BootView {
  readonly state: BootState;
  readonly lanPlugged: boolean;
}

export interface BootHandlers {
  /** Draw the boot screen for this state; called after every change. `null` means no boot screen (the desktop runs). */
  render(view: BootView | null): void;
  /** The beep that comes with the distorted logo. Silent until the author supplies a sound. */
  beep(): void;
  /** Load the desktop afresh behind the Safe Mode logo, so nothing of the wiped desktop is left. */
  reloadDesktop(): void;
}

export interface BootRuntime {
  key(key: string, down: boolean, repeat?: boolean): void;
  /** The current state, or null while the boot loop is not active. */
  state(): BootState | null;
  dispose(): void;
}

export function createBootRuntime(deps: {
  store: Store<GameState>;
  kernel: SimKernel;
  now: () => number;
  handlers: BootHandlers;
  timers: { set(fn: () => void, ms: number): unknown; clear(handle: unknown): void };
  cfg?: BootConfig;
}): BootRuntime {
  const { store, kernel, handlers } = deps;
  const cfg = deps.cfg ?? DEFAULT_BOOT_CONFIG;
  let state: BootState | null = null;
  let timer: unknown = null;
  let disposed = false;

  const sim = () => store.getState().sim;
  const lanPlugged = () => sim().network.link.plugged;
  const shouldRun = () => {
    const s = store.getState();
    return s.flags['stage1:complete'] === true && !(s.sim.power === 'on' && s.sim.bootMode !== null);
  };

  const draw = () => handlers.render(state && state.screen !== 'ready' ? { state, lanPlugged: lanPlugged() } : null);

  function apply(effect: BootEffect): void {
    switch (effect.t) {
      case 'power-on':
        kernel.step({ t: 'power/on' });
        break;
      case 'power-off':
        kernel.step({ t: 'power/off' });
        break;
      case 'set-lan':
        kernel.step({ t: 'net/set-lan', plugged: effect.plugged });
        break;
      case 'boot-safe':
        kernel.step({ t: 'boot', mode: 'safe' });
        break;
      case 'attempt':
        store.update((s) => ({ ...s, flags: { ...s.flags, [BOOT_ATTEMPT_FLAG]: effect.attempt } }));
        break;
      case 'beep':
        handlers.beep();
        break;
      case 'reload-desktop':
        handlers.reloadDesktop();
        break;
    }
  }

  function dispatch(ev: BootEvent): void {
    if (disposed || !state) return;
    const out = bootStep(state, ev, { lanPlugged: lanPlugged() }, cfg);
    const changed = out.state !== state;
    state = out.state;
    for (const e of out.effects) apply(e);
    // An effect can end the loop through the store (the Safe Mode boot), which clears the state.
    if (!state) return;
    if (changed || out.effects.length) draw();
    if (state.screen === 'ready') stop();
  }

  const schedule = () => {
    timer = deps.timers.set(() => {
      timer = null;
      dispatch({ t: 'tick', now: deps.now() });
      if (state && state.screen !== 'ready' && !disposed) schedule();
    }, BOOT_TICK_MS);
  };
  const stop = () => {
    if (timer !== null) deps.timers.clear(timer);
    timer = null;
    state = null;
    draw();
  };
  const start = () => {
    const attempt = Number(store.getState().flags[BOOT_ATTEMPT_FLAG] ?? 0);
    state = initialBootState(sim(), attempt, deps.now());
    if (state.screen === 'ready') {
      state = null;
      return;
    }
    draw();
    schedule();
  };

  // Start now if the loop is due, or as soon as it becomes due (the end of the haunting).
  if (shouldRun()) start();
  const off = store.subscribe(() => {
    if (disposed) return;
    if (!state && shouldRun()) start();
    else if (state && !shouldRun() && state.screen !== 'safe-logo') stop();
    else if (state) draw(); // the LAN state shown in the legend
  });

  return {
    key: (key, down, repeat = false) => dispatch({ t: 'key', key, down, repeat, now: deps.now() }),
    state: () => state,
    dispose() {
      disposed = true;
      if (timer !== null) deps.timers.clear(timer);
      off();
    },
  };
}
