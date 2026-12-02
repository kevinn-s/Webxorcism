/**
 * Objective definitions are structure only: ids, completion predicates, dependencies and the keys of their
 * text. No player-facing string lives in a definition; the text is in `src/game/stage2/text/<lang>.json` and is
 * found by key (stage2 design "Text").
 */
import type { SelectorName, SelectorResult } from '../selectors';

/** The only way a predicate reads game state: a named selector (stage2 Req 2.2). */
export type Read = <K extends SelectorName>(name: K) => SelectorResult<K>;

export type ItemKind = 'single' | 'set' | 'discovery';

/** The keys of the text an item shows. Built by the key helpers in `game/stage2/text/keys.ts`. */
export interface ItemText {
  readonly goal: string;
  /** Tier 1 direction, tier 2 method, tier 3 answer. */
  readonly hints: readonly [string, string, string];
}

export interface ItemDef {
  readonly id: string;
  readonly kind: ItemKind;
  /** Items that must be done first. A locked item is never marked done (stage2 Req 1.6). */
  readonly dependsOn?: readonly string[];
  /** Selectors this item reacts to. A change in one resets the idle hint timer. */
  readonly watches: readonly SelectorName[];
  /** Terminal paths the bridge reports on for this item (`GameState.game.watch`). */
  readonly watchPaths?: readonly string[];
  readonly done: (read: Read) => boolean;
  readonly text: ItemText;
}

export interface ObjectiveText {
  readonly title: string;
  readonly narration: string;
  /** A closing line, shown when the objective ends the stage. */
  readonly outro?: string;
}

export interface ObjectiveDef {
  readonly id: string;
  /** The checkpoint `reach` is called with when every item is done. Same as the id. */
  readonly checkpoint: string;
  readonly text: ObjectiveText;
  readonly items: readonly ItemDef[];
}
