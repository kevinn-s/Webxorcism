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
  flags: (s: GameState) => s.flags,
  // Sim slices (Core Req 14.7). Apps and predicates read the sim only through these and src/core/sim/select.ts.
  power: (s: GameState) => s.sim.power,
  bootMode: (s: GameState) => s.sim.bootMode,
  lanAtPowerOn: (s: GameState) => s.sim.lanAtPowerOn,
  processes: (s: GameState) => s.sim.processes,
  services: (s: GameState) => s.sim.services,
  tasks: (s: GameState) => s.sim.tasks,
  registry: (s: GameState) => s.sim.registry,
  accounts: (s: GameState) => s.sim.accounts,
  hosts: (s: GameState) => s.sim.hosts,
  eventLogs: (s: GameState) => s.sim.eventLogs,
  network: (s: GameState) => s.sim.network,
  binaries: (s: GameState) => s.sim.binaries,
  drives: (s: GameState) => s.sim.drives,
  shadowCopies: (s: GameState) => s.sim.shadowCopies,
  damage: (s: GameState) => s.sim.damage,
  db: (s: GameState) => s.sim.db,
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
