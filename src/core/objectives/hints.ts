/**
 * Hints (stage2 Req 4). Three tiers per item: 1 direction, 2 method, 3 answer. The player opens them one at a
 * time with `openHint`; nothing else changes `GameState.game.hints`. The tracker may highlight the hint action
 * of an idle item (`idleItems`) but never opens a tier by itself.
 */
import type { GameState, HintTier } from '../game-state';
import { SELECTORS } from '../selectors';
import { findItem, itemStatus } from './engine';
import type { ItemDef, ObjectiveDef } from './types';

/** An item with no change in the state it watches for this long may have its hint action highlighted (Req 4.4). */
export const IDLE_HINT_MS = 4 * 60_000;

export type OpenHintResult =
  | { ok: true; state: GameState; tier: 1 | 2 | 3 }
  | { ok: false; state: GameState; reason: 'unknown-item' | 'not-available' | 'all-open' };

/** The highest tier opened for an item (0 when none). */
export const openedTier = (state: GameState, itemId: string): HintTier => state.game.hints[itemId] ?? 0;

/**
 * Open the next tier of one item: exactly one step, never past 3, never back. Only an item the player can work on
 * right now (in the active objective, not done, not locked) has a hint to open; tiers already opened stay readable.
 */
export function openHint(defs: readonly ObjectiveDef[], state: GameState, itemId: string): OpenHintResult {
  if (!findItem(defs, itemId)) return { ok: false, state, reason: 'unknown-item' };
  if (itemStatus(defs, state, itemId) !== 'open') return { ok: false, state, reason: 'not-available' };
  const current = openedTier(state, itemId);
  if (current >= 3) return { ok: false, state, reason: 'all-open' };
  const tier = (current + 1) as 1 | 2 | 3;
  return { ok: true, tier, state: { ...state, game: { ...state.game, hints: { ...state.game.hints, [itemId]: tier } } } };
}

/** The text keys of the tiers opened so far, in order. */
export function openedHintKeys(item: ItemDef, state: GameState): readonly string[] {
  return item.text.hints.slice(0, openedTier(state, item.id));
}

/**
 * Items of the active objective that are open, still have a tier to give, and whose watched state has not
 * changed for `idleMs`. `lastChange` holds the time of the last change per item (see `refreshActivity`); an item
 * with no entry is not idle.
 */
export function idleItems(
  defs: readonly ObjectiveDef[],
  state: GameState,
  lastChange: Readonly<Record<string, number>>,
  now: number,
  idleMs: number = IDLE_HINT_MS,
): string[] {
  const active = defs.find((o) => o.id === state.game.objectives.active);
  if (!active) return [];
  return active.items
    .filter((item) => {
      const since = lastChange[item.id];
      return since !== undefined && now - since >= idleMs && itemStatus(defs, state, item.id) === 'open' && openedTier(state, item.id) < 3;
    })
    .map((item) => item.id);
}

/**
 * Keep the per-item "last change" times up to date: an open item of the active objective is stamped `now` the first
 * time it is seen, and again whenever a selector it watches changed between `prev` and `next`. Returns the same
 * object when nothing changed.
 */
export function refreshActivity(
  defs: readonly ObjectiveDef[],
  prev: GameState,
  next: GameState,
  lastChange: Readonly<Record<string, number>>,
  now: number,
): Readonly<Record<string, number>> {
  const active = defs.find((o) => o.id === next.game.objectives.active);
  if (!active) return lastChange;
  let out = lastChange;
  for (const item of active.items) {
    if (itemStatus(defs, next, item.id) !== 'open') continue;
    const changed = prev !== next && item.watches.some((name) => SELECTORS[name](prev) !== SELECTORS[name](next));
    if (out[item.id] === undefined || changed) out = { ...out, [item.id]: now };
  }
  return out;
}
