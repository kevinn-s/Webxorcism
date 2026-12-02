/**
 * The objective engine (stage2 Req 1 and 2). Pure: the same state and definitions give the same result.
 *
 * `evaluate` runs after every state change and, in order of the objective list:
 * 1. completes an objective whose checkpoint the game has already reached (`core:checkpoint`, set by `reach` or
 *    by a stage jump), latching its items, so a jump to a later checkpoint needs no replay of the earlier work;
 * 2. latches every item of the first unfinished objective whose dependencies are latched and whose predicate is
 *    true, repeating until nothing more latches (an item may unlock another in the same pass);
 * 3. when every item is latched, completes the objective and calls `reach(checkpoint)`, then continues with the
 *    next objective, so one call can cascade through several that are already satisfied;
 * 4. sets `active` to the first objective that is not complete, or null when all are.
 *
 * Progress is monotonic (Req 2.3): a latch is never removed, a completed objective stays complete, and `active`
 * only moves forward. It returns the same state reference when nothing changes, so running it twice is a no-op.
 * Predicates read state only through `read(selectorName)` (Req 2.2).
 */
import { CHECKPOINT_FLAG, reach, type CheckpointDef } from '../checkpoint';
import type { GameState } from '../game-state';
import { SELECTORS, type SelectorName } from '../selectors';
import type { ItemDef, ObjectiveDef, Read } from './types';

/** The only view of state a predicate gets. */
export const readerOf = (s: GameState): Read => ((name: SelectorName) => SELECTORS[name](s)) as Read;

export interface EvaluateOptions {
  /** A predicate that throws counts as not done; this hears about it. */
  onError?: (itemId: string, error: unknown) => void;
}

export function evaluate(defs: readonly ObjectiveDef[], state: GameState, checkpoints: readonly CheckpointDef[], opts: EvaluateOptions = {}): GameState {
  const before = state.game.objectives;
  let s = state;
  let done = before.done;
  let itemDone = before.itemDone;
  let active: string | null = null;

  const orderOf = (id: string) => checkpoints.find((c) => c.id === id)?.order;
  const reachedOrder = (st: GameState) => {
    const id = st.flags[CHECKPOINT_FLAG];
    return typeof id === 'string' ? (orderOf(id) ?? -Infinity) : -Infinity;
  };
  const latch = (id: string) => {
    if (itemDone[id]) return false;
    itemDone = { ...itemDone, [id]: true as const };
    return true;
  };
  const complete = (def: ObjectiveDef) => {
    for (const item of def.items) latch(item.id);
    if (!done[def.id]) done = { ...done, [def.id]: true as const };
  };
  const isDone = (item: ItemDef, read: Read) => {
    try {
      return item.done(read) === true;
    } catch (e) {
      opts.onError?.(item.id, e);
      return false;
    }
  };

  for (const def of defs) {
    const order = orderOf(def.checkpoint);
    if (done[def.id] || (order !== undefined && order <= reachedOrder(s))) {
      complete(def);
      continue;
    }
    const read = readerOf(s);
    let progressed = true;
    while (progressed) {
      progressed = false;
      for (const item of def.items) {
        if (itemDone[item.id]) continue;
        if (!(item.dependsOn ?? []).every((dep) => itemDone[dep])) continue;
        if (isDone(item, read) && latch(item.id)) progressed = true;
      }
    }
    if (def.items.every((item) => itemDone[item.id])) {
      complete(def);
      s = reach(s, checkpoints, def.checkpoint);
      continue;
    }
    active = def.id;
    break;
  }

  if (done === before.done && itemDone === before.itemDone && active === before.active) return s;
  return { ...s, game: { ...s.game, objectives: { ...s.game.objectives, active, done, itemDone } } };
}

// ---------------------------------------------------------------------------------------------------------
// Reading the result

export type ItemStatus = 'done' | 'locked' | 'open' | 'inactive';

export function findItem(defs: readonly ObjectiveDef[], itemId: string): { objective: ObjectiveDef; item: ItemDef } | null {
  for (const objective of defs) {
    const item = objective.items.find((i) => i.id === itemId);
    if (item) return { objective, item };
  }
  return null;
}

/**
 * `done`: latched. `locked`: in the active objective, with a dependency not done. `open`: in the active
 * objective and available to work on. `inactive`: in an objective that is not active.
 */
export function itemStatus(defs: readonly ObjectiveDef[], state: GameState, itemId: string): ItemStatus | null {
  const found = findItem(defs, itemId);
  if (!found) return null;
  const o = state.game.objectives;
  if (o.itemDone[itemId]) return 'done';
  if (o.active !== found.objective.id) return 'inactive';
  return (found.item.dependsOn ?? []).every((dep) => o.itemDone[dep]) ? 'open' : 'locked';
}

export function activeObjective(defs: readonly ObjectiveDef[], state: GameState): ObjectiveDef | null {
  const id = state.game.objectives.active;
  return id === null ? null : (defs.find((o) => o.id === id) ?? null);
}

// ---------------------------------------------------------------------------------------------------------
// Narration and banner: once per save, in order (Req 1.1, 1.2)

export type IntroStep = 'narration' | 'banner';

/** What the HUD shows next for the active objective: its narration, then its banner, then nothing. */
export function pendingIntro(defs: readonly ObjectiveDef[], state: GameState): { objectiveId: string; step: IntroStep } | null {
  const objective = activeObjective(defs, state);
  if (!objective) return null;
  const seen = state.game.objectives.introduced[objective.id];
  if (!seen?.narration) return { objectiveId: objective.id, step: 'narration' };
  if (!seen.banner) return { objectiveId: objective.id, step: 'banner' };
  return null;
}

/** Record that the HUD showed a step. The banner cannot be recorded before the narration. */
export function markIntroduced(state: GameState, objectiveId: string, step: IntroStep): GameState {
  const seen = state.game.objectives.introduced[objectiveId] ?? { narration: false, banner: false };
  if (seen[step]) return state;
  if (step === 'banner' && !seen.narration) return state;
  const introduced = { ...state.game.objectives.introduced, [objectiveId]: { ...seen, [step]: true } };
  return { ...state, game: { ...state.game, objectives: { ...state.game.objectives, introduced } } };
}
