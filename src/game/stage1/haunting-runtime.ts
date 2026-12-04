/**
 * Running the haunting timeline on the live game. `hauntingStep` (pure) decides what happens and when; this module
 * feeds it the clock, the first malware reply and the QTA keys, and turns each effect into either a sim action
 * (the fork, the damage, the power-off) or a call on a handler (pop-ups, glitch, Start menu, input block). The
 * handlers are the bridge and the overlays; this file touches neither the DOM nor the desktop.
 */
import type { EventBus, Unsubscribe } from '../../core/bus';
import type { SeraEvents } from '../../core/events';
import type { FlagValue, GameState } from '../../core/game-state';
import type { SimKernel } from '../../core/sim/kernel';
import type { Store } from '../../core/store';
import { END_OF_STAGE1_FLAGS } from '../checkpoints';
import { HELPER_IMAGE } from '../stage2/commands/sim-queries';
import { DAMAGE } from '../stage2/story';
import { replyId } from './commands/system';
import {
  DEFAULT_HAUNTING_CONFIG,
  hauntingStep,
  initialHauntingState,
  resumeHaunting,
  type HauntingConfig,
  type HauntingEffect,
  type HauntingEvent,
  type HauntingPhase,
  type HauntingState,
} from './haunting';

/** The save flag that remembers how far the haunting got, so a reload resumes at the last stage (stage1 Req 9.4). */
export const HAUNTING_FLAG = 'stage1:haunting';

export interface HauntingHandlers {
  popup(n: number): void;
  glitch(intensity: number): void;
  hideStart(): void;
  hideShutdown(): void;
  wipeStep(step: number, of: number): void;
  blockInput(): void;
  qtaPrompt(): void;
  qtaProgress(progress: number): void;
  /** The machine has been switched off: the screen goes dark. */
  powerOff(): void;
}

export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export interface HauntingRuntime {
  /** A key event from the input block. Only the QTA key matters. */
  key(down: boolean, key: string): void;
  /** One pop-up was closed by the player. */
  popupClosed(): void;
  phase(): HauntingPhase;
  dispose(): void;
}

export const TICK_MS = 100;

export function createHauntingRuntime(deps: {
  store: Store<GameState>;
  bus: EventBus<SeraEvents>;
  kernel: SimKernel;
  now: () => number;
  handlers: HauntingHandlers;
  timers: Timers;
  cfg?: HauntingConfig;
}): HauntingRuntime {
  const { store, bus, kernel, handlers } = deps;
  const cfg = deps.cfg ?? DEFAULT_HAUNTING_CONFIG;
  let state: HauntingState = initialHauntingState();
  let disposed = false;

  const setFlags = (flags: Record<string, FlagValue>) => store.update((s) => ({ ...s, flags: { ...s.flags, ...flags } }));

  function apply(effect: HauntingEffect): void {
    switch (effect.t) {
      case 'spawn': {
        const helper = store.getState().sim.processes.find((p) => p.name === HELPER_IMAGE);
        if (helper) kernel.step({ t: 'proc/spawn', pid: helper.pid, count: effect.count });
        break;
      }
      case 'damage':
        kernel.step({ t: 'damage/apply', systemFiles: [...DAMAGE.systemFiles], diskErrors: DAMAGE.diskErrors, bootSector: DAMAGE.bootSector, lockedDirs: [...DAMAGE.lockedDirs] });
        break;
      case 'power-off':
        // The machine is off, so its adapter is down, as the Stage 2 seed has it (whatever the player did in step 3).
        kernel.step({ t: 'net/set-adapter', enabled: false });
        kernel.step({ t: 'power/off' });
        handlers.powerOff();
        break;
      case 'done':
        setFlags({ ...END_OF_STAGE1_FLAGS, [HAUNTING_FLAG]: 'done' });
        break;
      case 'popup':
        handlers.popup(effect.n);
        break;
      case 'glitch':
        handlers.glitch(effect.intensity);
        break;
      case 'hide-start':
        handlers.hideStart();
        break;
      case 'hide-shutdown':
        handlers.hideShutdown();
        break;
      case 'wipe-step':
        handlers.wipeStep(effect.step, effect.of);
        break;
      case 'block-input':
        handlers.blockInput();
        break;
      case 'qta-prompt':
        handlers.qtaPrompt();
        break;
      case 'qta-progress':
        handlers.qtaProgress(effect.progress);
        break;
    }
  }

  function dispatch(ev: HauntingEvent): void {
    if (disposed) return;
    const before = state.phase;
    const out = hauntingStep(state, ev, cfg);
    state = out.state;
    if (state.phase !== before && state.phase !== 'done') setFlags({ [HAUNTING_FLAG]: state.phase });
    for (const effect of out.effects) apply(effect);
    if (state.phase === 'done') stopTimer();
  }

  let timer: unknown = null;
  const stopTimer = () => {
    if (timer !== null) deps.timers.clear(timer);
    timer = null;
  };
  const schedule = () => {
    timer = deps.timers.set(() => {
      dispatch({ t: 'tick', now: deps.now() });
      if (!disposed && state.phase !== 'done') schedule();
    }, TICK_MS);
  };

  // Stage 1 is over once `stage1:complete` is set (a Stage 2 checkpoint sets it too). From then on the malware can
  // still answer `pkill`, but the haunting never starts: pop-ups and the wipe are Stage 1 only (decision S1-1).
  const stageOver = () => store.getState().flags['stage1:complete'] === true;

  // Resume where the save left off, or wait for the first reply.
  const saved = store.getState().flags[HAUNTING_FLAG];
  const repliedBefore = store.getState().game.discoveries[replyId(1)] !== undefined;
  if (stageOver() && saved !== 'done') {
    state = { ...initialHauntingState(), phase: 'done' };
  } else if (saved === 'done') {
    state = { ...initialHauntingState(), phase: 'done' };
  } else if (saved === 'climax' || saved === 'wipe' || saved === 'lockout') {
    const resumed = resumeHaunting(saved, deps.now(), cfg);
    state = resumed.state;
    // A jump straight to the lockout has not seen the wipe, so the damage it writes is still missing.
    if (saved === 'lockout' && store.getState().sim.damage.lockedDirs.length === 0) apply({ t: 'damage' });
    for (const e of resumed.effects) apply(e);
    schedule();
  } else if (saved === 'reply' || repliedBefore) {
    dispatch({ t: 'reply-shown', now: deps.now() });
    schedule();
  } else {
    schedule();
  }

  const offs: Unsubscribe[] = [
    bus.on('game:action', ({ action, result }) => {
      if (result.ok && action.t === 'discover' && action.id === replyId(1) && state.phase === 'calm' && !stageOver()) dispatch({ t: 'reply-shown', now: deps.now() });
    }),
  ];

  return {
    key: (down, key) => dispatch({ t: 'key', down, key, now: deps.now() }),
    popupClosed: () => dispatch({ t: 'popup-closed' }),
    phase: () => state.phase,
    dispose() {
      disposed = true;
      stopTimer();
      offs.forEach((off) => off());
    },
  };
}
