/**
 * `sys.game`: the game-state seam for the Build apps inside the desktop iframe (stage2 Req 3.5, 15.1).
 *
 * Apps never see the Store. They call:
 * - `select(name)` for a named slice (frozen, so an app cannot mutate game state through it),
 * - `dispatch(action)` for one named, validated game action,
 * - `subscribe(fn)` to hear which selectors changed.
 *
 * Calls come from another realm (the iframe), so all input is validated in `dispatchGameAction`. A listener
 * that throws (for example one left behind by a closed window) is dropped after it throws.
 */
import type { EventBus, Unsubscribe } from '../core/bus';
import type { SeraEvents } from '../core/events';
import { dispatchGameAction, type ActionResult } from '../core/game-actions';
import type { GameState } from '../core/game-state';
import { SELECTORS, changedSelectors, isSelectorName, type SelectorName, type SelectorResult } from '../core/selectors';
import type { SimKernel } from '../core/sim/kernel';
import type { Store } from '../core/store';

export interface GameBridge {
  readonly version: 1;
  select<K extends SelectorName>(name: K): SelectorResult<K>;
  dispatch(action: unknown): ActionResult;
  subscribe(fn: (changed: readonly SelectorName[]) => void): Unsubscribe;
  /**
   * End a process from the Task Manager (`proc/end`, `by: 'gui'`). The sim decides; a refusal returns its reason
   * ("Access is denied."). Apps get this one sim action only, not the sim kernel.
   */
  endProcess(pid: number): { ok: true } | { ok: false; reason: string };
}

export interface GameBridgeDeps {
  store: Store<GameState>;
  bus: EventBus<SeraEvents>;
  now: () => number;
  examiner: string;
  /** The sim kernel, for `endProcess`. Without it, `endProcess` always refuses. */
  sim?: SimKernel;
  onListenerError?: (e: unknown) => void;
}

export function createGameBridge(deps: GameBridgeDeps): GameBridge {
  const { store, bus } = deps;
  const onError = deps.onListenerError ?? ((e: unknown) => console.warn('sys.game listener failed and was removed', e));
  let listeners: ((changed: readonly SelectorName[]) => void)[] = [];

  store.subscribe((next, prev) => {
    const changed = changedSelectors(prev, next);
    if (!changed.length) return;
    const frozen = Object.freeze(changed);
    for (const fn of [...listeners]) {
      try {
        fn(frozen);
      } catch (e) {
        listeners = listeners.filter((l) => l !== fn);
        onError(e);
      }
    }
  });

  const bridge: GameBridge = {
    version: 1,
    select(name) {
      if (!isSelectorName(name)) throw new TypeError(`sys.game.select: unknown selector ${String(name).slice(0, 40)}`);
      return SELECTORS[name](store.getState()) as SelectorResult<typeof name>;
    },
    dispatch(raw) {
      let out: ReturnType<typeof dispatchGameAction> | null = null;
      store.update((s) => {
        out = dispatchGameAction(s, raw, { now: deps.now(), examiner: deps.examiner });
        return out.state;
      });
      const res = out as ReturnType<typeof dispatchGameAction> | null;
      if (!res) return { ok: false, reason: 'not applied' };
      if (res.action && res.result.ok) bus.emit('game:action', { action: res.action, result: res.result });
      else if (!res.result.ok) bus.emit('game:action-refused', { reason: res.result.reason });
      // Return a fresh plain object: the caller lives in another realm and must not hold our internals.
      return res.result.ok ? { ok: true, changed: res.result.changed } : { ok: false, reason: res.result.reason };
    },
    endProcess(pid) {
      if (!deps.sim) return { ok: false, reason: 'The process list is not available.' };
      if (typeof pid !== 'number' || !Number.isInteger(pid) || pid < 0) return { ok: false, reason: 'The process id is not valid.' };
      const res = deps.sim.step({ t: 'proc/end', pid, by: 'gui' });
      return res.ok ? { ok: true } : { ok: false, reason: res.reason };
    },
    subscribe(fn) {
      if (typeof fn !== 'function') throw new TypeError('sys.game.subscribe: listener must be a function');
      listeners = [...listeners, fn];
      let live = true;
      return () => {
        if (!live) return;
        live = false;
        listeners = listeners.filter((l) => l !== fn);
      };
    },
  };
  return Object.freeze(bridge);
}

/** Publish the bridge on the desktop host. Only src/bridge/ touches upstream objects (Core Req 15.4). */
export function installGameBridge(sys: Record<string, unknown>, bridge: GameBridge): void {
  Object.defineProperty(sys, 'game', { value: bridge, configurable: true, enumerable: true, writable: false });
}
