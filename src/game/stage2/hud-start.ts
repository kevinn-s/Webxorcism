/**
 * Start the Stage 2 HUD: the string table, the objectives and the bark controller, bound to the DOM layer.
 * Kept out of `main.ts` so the composition is one call.
 */
import type { GameState } from '../../core/game-state';
import type { Store } from '../../core/store';
import { mountHud, type HudHandle } from '../../hud/hud';
import { createHudModel } from '../../hud/hud-model';
import type { BarkController } from './bark-runtime';
import { GAME_OBJECTIVES } from '../objectives';
import { STAGE1_OBJECTIVE_TEXT, stage1ObjectiveParams } from '../stage1/objective-text';
import { TEXT_TABLES, createText } from './text';
import { HUD_TEXT_KEYS } from './text/keys';
import { stage2Params } from './text/params';

export function startHud(deps: { store: Store<GameState>; barks: BarkController; now: () => number }): HudHandle {
  // One narrator speaks both stages: the Stage 1 words are added to the English table.
  const tables = { ...TEXT_TABLES, en: { ...TEXT_TABLES.en, ...STAGE1_OBJECTIVE_TEXT } };
  const text = createText({ ...stage2Params(), ...stage1ObjectiveParams() }, { tables });
  const model = createHudModel({ store: deps.store, defs: GAME_OBJECTIVES, text, barks: deps.barks, now: deps.now });
  const labels = {
    trackerLabel: text.get(HUD_TEXT_KEYS.trackerLabel),
    subtitleLabel: text.get(HUD_TEXT_KEYS.subtitleLabel),
    hintAction: text.get(HUD_TEXT_KEYS.hintAction),
    hintListLabel: text.get(HUD_TEXT_KEYS.hintListLabel),
    itemDone: text.get(HUD_TEXT_KEYS.itemDone),
    itemOpen: text.get(HUD_TEXT_KEYS.itemOpen),
    itemLocked: text.get(HUD_TEXT_KEYS.itemLocked),
  };
  return mountHud({ model, labels, mode: () => deps.store.getState().settings.viewMode });
}
