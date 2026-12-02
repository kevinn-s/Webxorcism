/**
 * Text keys. Code refers to player-facing text only through these functions (localization style): a key is a
 * dotted id such as `item.pe-2.hint.3`, and the words live in `en.json` (and one file per language).
 *
 * Key scheme:
 *   objective.<id>.title | narration | outro
 *   item.<id>.goal | item.<id>.hint.1 | .2 | .3
 *   bark.<action>.<group>.right | .wrong            (scripted barks, grouped by the records they describe)
 *   bark.generic.<action>.right | .wrong            (fallback when a record has no scripted bark)
 *   bark.neutral.<n>                                 (rotating neutral lines for repeated wrong actions)
 */
import type { ItemText, ObjectiveText } from '../../../core/objectives/types';

export type BarkAction = 'pin' | 'tag' | 'flag' | 'discover' | 'stage-clean' | 'sim' | 'denied';
export type BarkOutcome = 'right' | 'wrong';
export type HintTier = 1 | 2 | 3;

export const NEUTRAL_VARIANTS = 4;

export const textKey = {
  objectiveTitle: (id: string) => `objective.${id}.title`,
  objectiveNarration: (id: string) => `objective.${id}.narration`,
  objectiveOutro: (id: string) => `objective.${id}.outro`,
  itemGoal: (id: string) => `item.${id}.goal`,
  itemHint: (id: string, tier: HintTier) => `item.${id}.hint.${tier}`,
  bark: (action: BarkAction, group: string, outcome: BarkOutcome) => `bark.${action}.${group}.${outcome}`,
  genericBark: (action: BarkAction, outcome: BarkOutcome) => `bark.generic.${action}.${outcome}`,
  neutralBark: (n: number) => `bark.neutral.${n}`,
} as const;

/** The HUD's own interface words: labels, the hint action and the item states read by screen readers. */
export const HUD_TEXT_KEYS = {
  trackerLabel: 'hud.tracker.label',
  subtitleLabel: 'hud.subtitle.label',
  hintAction: 'hud.hint.action',
  hintListLabel: 'hud.hint.list',
  itemDone: 'hud.item.done',
  itemOpen: 'hud.item.open',
  itemLocked: 'hud.item.locked',
} as const;

export const objectiveText = (id: string, withOutro = false): ObjectiveText => ({
  title: textKey.objectiveTitle(id),
  narration: textKey.objectiveNarration(id),
  ...(withOutro ? { outro: textKey.objectiveOutro(id) } : {}),
});

export const itemText = (id: string): ItemText => ({
  goal: textKey.itemGoal(id),
  hints: [textKey.itemHint(id, 1), textKey.itemHint(id, 2), textKey.itemHint(id, 3)],
});
