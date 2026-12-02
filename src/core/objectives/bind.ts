/**
 * Run the objective engine after every store update (design: "evaluate runs after every Store update").
 * The engine returns the same state when nothing changes, so the update it makes settles in one step; a
 * re-entrant call from its own update is skipped.
 */
import type { CheckpointDef } from '../checkpoint';
import type { Unsubscribe } from '../bus';
import type { GameState } from '../game-state';
import type { Store } from '../store';
import { evaluate, type EvaluateOptions } from './engine';
import type { ObjectiveDef } from './types';

export function bindObjectives(store: Store<GameState>, defs: readonly ObjectiveDef[], checkpoints: readonly CheckpointDef[], opts: EvaluateOptions = {}): Unsubscribe {
  let running = false;
  const run = () => {
    if (running) return;
    running = true;
    try {
      store.update((s) => evaluate(defs, s, checkpoints, opts));
    } finally {
      running = false;
    }
  };
  run();
  return store.subscribe(run);
}
