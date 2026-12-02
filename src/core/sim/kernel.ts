/**
 * Applying sim actions to GameState (Core Req 14.3, 14.4).
 *
 * `applySim` is pure: it runs `simStep` on `state.sim` and, when the sim changed, appends the action to
 * `simLog`. `createSimKernel` wraps it around a Store and announces the outcome on the bus:
 * `sim:changed` with the action type, or `sim:denied` with the reason.
 */
import type { EventBus } from '../bus';
import type { SeraEvents } from '../events';
import type { GameState } from '../game-state';
import type { Store } from '../store';
import { MAX_SIM_LOG, type SimAction } from './actions';
import type { SimState } from './model';
import { simStep, replaySim, type SimResult, type SimRule } from './step';

export interface ApplyOutput {
  readonly state: GameState;
  readonly result: SimResult;
  /** True when the sim state changed (and the action was logged). */
  readonly changed: boolean;
}

export function applySim(state: GameState, action: SimAction, rules: readonly SimRule[]): ApplyOutput {
  const out = simStep(state.sim, action, rules);
  if (!out.result.ok) return { state, result: out.result, changed: false };
  if (out.state === state.sim) return { state, result: out.result, changed: false };
  if (state.simLog.length >= MAX_SIM_LOG) return { state, result: { ok: false, reason: 'The action log is full.', code: 'log-full' }, changed: false };
  return { state: { ...state, sim: out.state, simLog: [...state.simLog, action] }, result: out.result, changed: true };
}

/** Rebuild `sim` from a baseline and the state's own log (after loading a save). */
export function hydrateSim(state: GameState, baseline: SimState, rules: readonly SimRule[]): GameState {
  return { ...state, sim: replaySim(baseline, state.simLog, rules) };
}

export interface SimKernel {
  step(action: SimAction): SimResult;
}

export function createSimKernel(deps: { store: Store<GameState>; bus: EventBus<SeraEvents>; rules: readonly SimRule[] }): SimKernel {
  return {
    step(action) {
      let out: ApplyOutput | null = null;
      deps.store.update((s) => {
        out = applySim(s, action, deps.rules);
        return out.state;
      });
      const res = out as ApplyOutput | null;
      if (!res) return { ok: false, reason: 'not applied' };
      if (!res.result.ok) {
        deps.bus.emit('sim:denied', { type: action.t, reason: res.result.reason, ...(res.result.code ? { code: res.result.code } : {}) });
      } else if (res.changed) {
        deps.bus.emit('sim:changed', { type: action.t, action });
      }
      return res.result;
    },
  };
}
