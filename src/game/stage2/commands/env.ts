/** The game side of the Terminal commands: how they read the sim, change it, and record discoveries. */
import type { ActionResult } from '../../../core/game-actions';
import type { GameState } from '../../../core/game-state';
import type { SimKernel } from '../../../core/sim/kernel';
import { simStep, type SimRule } from '../../../core/sim/step';
import type { Store } from '../../../core/store';
import type { CommandEnv } from './types';

export function createCommandEnv(deps: {
  store: Store<GameState>;
  kernel: SimKernel;
  rules: readonly SimRule[];
  /** `sys.game.dispatch` of the bridge, so a discovery is validated and announced like one from an app. */
  dispatch: (action: unknown) => ActionResult;
}): CommandEnv {
  return {
    sim: () => deps.store.getState().sim,
    step: (action) => deps.kernel.step(action),
    check: (action) => simStep(deps.store.getState().sim, action, deps.rules).result,
    discover: (id, via) => void deps.dispatch({ t: 'discover', id, via }),
    discovered: (id) => deps.store.getState().game.discoveries[id] !== undefined,
  };
}
