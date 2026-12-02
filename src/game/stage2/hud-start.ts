/**
 * Start the Stage 2 HUD: the string table, the objectives and the bark controller, bound to the DOM layer.
 * Kept out of `main.ts` so the composition is one call.
 */
import type { GameState } from '../../core/game-state';
import type { Store } from '../../core/store';
import { mountHud, type HudHandle } from '../../hud/hud';
import { createHudModel } from '../../hud/hud-model';
import type { BarkController } from './bark-runtime';
import { OBJECTIVES } from './objectives';
import { createText } from './text';
import { HUD_TEXT_KEYS } from './text/keys';
import { stage2Params } from './text/params';

export function startHud(deps: { store: Store<GameState>; barks: BarkController; now: () => number }): HudHandle {
  const text = createText(stage2Params());
  const model = createHudModel({ store: deps.store, defs: OBJECTIVES, text, barks: deps.barks, now: deps.now });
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
