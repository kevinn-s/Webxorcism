/**
 * Named selectors over GameState (Core Req 14.7, stage2 Req 2.2). Predicates and the Build apps read state
 * only through these. Slice selectors return the stored reference, so a change check is `!==`.
 */
import type { GameState } from './game-state';

export const SELECTORS = {
  pins: (s: GameState) => s.game.judgements.pins,
  tags: (s: GameState) => s.game.judgements.tags,
  stagedClean: (s: GameState) => s.game.judgements.stagedClean,
  inspected: (s: GameState) => s.game.judgements.inspected,
  logFlags: (s: GameState) => s.game.judgements.flags,
  custody: (s: GameState) => s.game.judgements.custody,
  discoveries: (s: GameState) => s.game.discoveries,
  report: (s: GameState) => s.game.report,
  hints: (s: GameState) => s.game.hints,
  objectives: (s: GameState) => s.game.objectives,
  watch: (s: GameState) => s.game.watch,
  viewMode: (s: GameState) => s.settings.viewMode,
} as const;

export type SelectorName = keyof typeof SELECTORS;
export type SelectorResult<K extends SelectorName> = ReturnType<(typeof SELECTORS)[K]>;
export const SELECTOR_NAMES = Object.keys(SELECTORS) as SelectorName[];

export function isSelectorName(x: unknown): x is SelectorName {
  return typeof x === 'string' && Object.prototype.hasOwnProperty.call(SELECTORS, x);
}

/** Names of the selectors whose value differs between two states. */
export function changedSelectors(prev: GameState, next: GameState): SelectorName[] {
  if (prev === next) return [];
  return SELECTOR_NAMES.filter((name) => SELECTORS[name](prev) !== SELECTORS[name](next));
}
