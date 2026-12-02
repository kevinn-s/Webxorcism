/**
 * What the HUD shows at a given time (stage2 Req 1, 4, 5). DOM-free, so it is unit-tested in Node; `hud.ts`
 * renders its view.
 *
 * Order for the active objective (Req 1.1): its narration as a subtitle, then its banner for `BANNER_MS`, then
 * the tracker. Each step is recorded in GameState when it has been shown (`markIntroduced`), so a reload replays
 * nothing (Req 1.2). A narration line takes priority over a bark and blocks barks while it shows (Req 5.7).
 * Barks come from the bark controller, which already paces and dedupes them.
 *
 * Time comes from `now()`, so tests and the stage hook can move it forward.
 */
import { barkDurationMs } from '../core/barks/types';
import type { GameState } from '../core/game-state';
import { activeObjective, itemStatus, markIntroduced, pendingIntro } from '../core/objectives/engine';
import { IDLE_HINT_MS, idleItems, openHint, openedHintKeys, openedTier, refreshActivity } from '../core/objectives/hints';
import type { ObjectiveDef } from '../core/objectives/types';
import type { Store } from '../core/store';

/** How long the banner stays up before it dismisses itself (decision 14). */
export const BANNER_MS = 4000;

export interface TextSource {
  get(key: string): string;
}

/** What the bark controller offers the HUD: the next due line, and the narration gate. */
export interface BarkSource {
  poll(now: number): { key: string } | null;
  setNarration(active: boolean): void;
}

export type ItemViewStatus = 'done' | 'open' | 'locked';

export interface TrackerItemView {
  readonly id: string;
  readonly goal: string;
  readonly status: ItemViewStatus;
  /** The text of every hint tier opened so far, in order. */
  readonly hints: readonly string[];
  /** The hint action is offered: the item is open and has a tier left. */
  readonly canHint: boolean;
  /** No change in what the item watches for the idle time: the hint action may be highlighted, never opened. */
  readonly idle: boolean;
}

export interface HudView {
  readonly subtitle: { readonly kind: 'narration' | 'bark'; readonly text: string } | null;
  readonly banner: { readonly title: string } | null;
  readonly tracker: { readonly title: string; readonly items: readonly TrackerItemView[] } | null;
}

interface Showing {
  readonly kind: 'narration' | 'bark';
  readonly text: string;
  readonly until: number;
  readonly objectiveId?: string;
}

export interface HudModel {
  /** Advance to `now()` and return what to show. Records a narration or banner as shown once its time is up. */
  tick(): HudView;
  /** The player asked for a hint on an item. Returns whether a tier was opened. */
  requestHint(itemId: string): boolean;
  dispose(): void;
}

export function createHudModel(deps: {
  store: Store<GameState>;
  defs: readonly ObjectiveDef[];
  text: TextSource;
  barks: BarkSource;
  now: () => number;
  idleMs?: number;
}): HudModel {
  const { store, defs, text, barks, now } = deps;
  const idleMs = deps.idleMs ?? IDLE_HINT_MS;
  let showing: Showing | null = null;
  let banner: { objectiveId: string; title: string; until: number } | null = null;
  let lastChange: Readonly<Record<string, number>> = refreshActivity(defs, store.getState(), store.getState(), {}, now());

  const offActivity = store.subscribe((next, prev) => {
    lastChange = refreshActivity(defs, prev, next, lastChange, now());
  });

  const record = (objectiveId: string, step: 'narration' | 'banner') => store.update((s) => markIntroduced(s, objectiveId, step));

  function advance(t: number): void {
    // 1. Finish what has run its time, and record it.
    if (showing && t >= showing.until) {
      const done = showing;
      showing = null;
      if (done.kind === 'narration') {
        barks.setNarration(false);
        if (done.objectiveId) record(done.objectiveId, 'narration');
      }
    }
    if (banner && t >= banner.until) {
      const done = banner;
      banner = null;
      record(done.objectiveId, 'banner');
    }

    // 2. Start the next introduction step. Narration replaces a bark (it takes priority); the banner follows it.
    const state = store.getState();
    const intro = pendingIntro(defs, state);
    const def = intro ? defs.find((o) => o.id === intro.objectiveId) : undefined;
    if (intro && def && intro.step === 'narration' && showing?.kind !== 'narration') {
      const line = text.get(def.text.narration);
      showing = { kind: 'narration', text: line, until: t + barkDurationMs(line), objectiveId: def.id };
      barks.setNarration(true);
    } else if (intro && def && intro.step === 'banner' && !banner && showing?.kind !== 'narration') {
      banner = { objectiveId: def.id, title: text.get(def.text.title), until: t + BANNER_MS };
    }

    // 3. A bark, when nothing else holds the subtitle.
    if (!showing) {
      const next = barks.poll(t);
      if (next) {
        const line = text.get(next.key);
        showing = { kind: 'bark', text: line, until: t + barkDurationMs(line) };
      }
    }
  }

  function trackerView(state: GameState): HudView['tracker'] {
    const objective = activeObjective(defs, state);
    // The tracker appears once the narration and the banner have been shown (Req 1.1).
    if (!objective || pendingIntro(defs, state)) return null;
    const idle = new Set(idleItems(defs, state, lastChange, now(), idleMs));
    const items = objective.items.map((item): TrackerItemView => {
      const status = (itemStatus(defs, state, item.id) ?? 'locked') as ItemViewStatus;
      return {
        id: item.id,
        goal: text.get(item.text.goal),
        status,
        hints: openedHintKeys(item, state).map((key) => text.get(key)),
        canHint: status === 'open' && openedTier(state, item.id) < 3,
        idle: idle.has(item.id),
      };
    });
    return { title: text.get(objective.text.title), items };
  }

  return {
    tick() {
      advance(now());
      const state = store.getState();
      return {
        subtitle: showing ? { kind: showing.kind, text: showing.text } : null,
        banner: banner ? { title: banner.title } : null,
        tracker: trackerView(state),
      };
    },
    requestHint(itemId) {
      let opened = false;
      store.update((s) => {
        const r = openHint(defs, s, itemId);
        opened = r.ok;
        return r.state;
      });
      return opened;
    },
    dispose() {
      offActivity();
      barks.setNarration(false);
    },
  };
}
