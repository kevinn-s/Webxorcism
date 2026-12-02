import { describe, expect, it } from 'vitest';
import { barkDurationMs } from '../../src/core/barks/types';
import { createBarkQueue } from '../../src/core/barks';
import { applyCheckpoint, resolveCheckpoint } from '../../src/core/checkpoint';
import { applyGameAction } from '../../src/core/game-actions';
import { defaultGameState, type GameState } from '../../src/core/game-state';
import { bindObjectives } from '../../src/core/objectives/bind';
import { createStore } from '../../src/core/store';
import { CHECKPOINTS } from '../../src/game/checkpoints';
import { OBJECTIVES } from '../../src/game/stage2/objectives';
import { STAGE2_RULES } from '../../src/game/stage2/rules';
import { seedStage2Sim } from '../../src/game/stage2/sim-seed';
import { TIMELINE_EXPECTED } from '../../src/game/stage2/story';
import { createText } from '../../src/game/stage2/text';
import { stage2Params } from '../../src/game/stage2/text/params';
import { BANNER_MS, createHudModel } from '../../src/hud/hud-model';

const text = createText(stage2Params(), { onProblem: (m) => { throw new Error(m); } });
const ctx = { now: 1, examiner: 'A. Reyes (IR analyst)' };

function setup() {
  const r = resolveCheckpoint(CHECKPOINTS, 's2-safe-mode');
  if (!r.ok) throw new Error('resolve');
  const store = createStore<GameState>(applyCheckpoint(defaultGameState(), r.value, { baseline: seedStage2Sim(), rules: STAGE2_RULES }), { freeze: true });
  bindObjectives(store, OBJECTIVES, CHECKPOINTS);
  let t = 1_000_000;
  const queue = createBarkQueue({ minGapMs: 0, dedupeMs: 0 });
  const model = createHudModel({ store, defs: OBJECTIVES, text, barks: queue, now: () => t, idleMs: 60_000 });
  return { store, model, queue, advance: (ms: number) => (t += ms), at: () => t };
}

const narrationOf = (id: string) => text.get(`objective.${id}.narration`);

describe('the HUD model (stage2 Req 1.1, 1.2, 5.7)', () => {
  it('plays narration, then the banner, then the tracker; each step is recorded once shown', () => {
    const { store, model, advance } = setup();
    let v = model.tick();
    expect(v.subtitle).toEqual({ kind: 'narration', text: narrationOf('s2-timeline') });
    expect(v.banner).toBeNull();
    expect(v.tracker).toBeNull();

    advance(barkDurationMs(narrationOf('s2-timeline')));
    v = model.tick();
    expect(store.getState().game.objectives.introduced['s2-timeline']).toEqual({ narration: true, banner: false });
    expect(v.subtitle).toBeNull();
    expect(v.banner).toEqual({ title: 'Rebuild what happened' });
    expect(v.tracker).toBeNull();

    advance(BANNER_MS - 1);
    expect(model.tick().banner).not.toBeNull(); // still up just before 4 s
    advance(1);
    v = model.tick();
    expect(v.banner).toBeNull();
    expect(store.getState().game.objectives.introduced['s2-timeline']).toEqual({ narration: true, banner: true });
    expect(v.tracker?.title).toBe('Rebuild what happened');
    expect(v.tracker?.items.map((i) => [i.id, i.status, i.canHint])).toEqual([['tl-1', 'open', true]]);
  });

  it('a narration blocks barks and replaces one that is showing (narration has priority)', () => {
    const { store, model, queue, advance } = setup();
    model.tick(); // narration starts
    queue.push({ action: 'tag', record: 'x', outcome: 'right', key: 'bark.tag.stager.right', neutral: false }, 0);
    expect(model.tick().subtitle?.kind).toBe('narration');
    advance(barkDurationMs(narrationOf('s2-timeline')));
    const v = model.tick();
    expect(v.subtitle).toEqual({ kind: 'bark', text: text.get('bark.tag.stager.right') }); // released after the narration
    // Skip ahead to the next objective: its narration replaces the bark at once.
    store.update((s) => {
      let n = s;
      for (const [slot, ids] of Object.entries(TIMELINE_EXPECTED) as [string, readonly string[]][]) n = applyGameAction(n, { t: 'timeline/pin', slotId: slot, recordId: ids[0]! }, ctx).state;
      return n;
    });
    expect(model.tick().subtitle).toEqual({ kind: 'narration', text: narrationOf('s2-origin') });
  });

  it('a reload after the introduction replays nothing and shows the tracker at once', () => {
    const { store, model, advance } = setup();
    model.tick();
    advance(barkDurationMs(narrationOf('s2-timeline')));
    model.tick();
    advance(BANNER_MS);
    model.tick();
    // A fresh model over the same (saved) state.
    const fresh = createHudModel({ store, defs: OBJECTIVES, text, barks: createBarkQueue(), now: () => 0 });
    const v = fresh.tick();
    expect(v.subtitle).toBeNull();
    expect(v.banner).toBeNull();
    expect(v.tracker?.items).toHaveLength(1);
  });

  it('the hint action opens one tier per use and shows the opened tiers; then the action goes away', () => {
    const { model, advance } = setup();
    model.tick();
    advance(barkDurationMs(narrationOf('s2-timeline')));
    model.tick();
    advance(BANNER_MS);
    for (const tier of [1, 2, 3]) {
      expect(model.requestHint('tl-1')).toBe(true);
      const item = model.tick().tracker!.items[0]!;
      expect(item.hints).toEqual([1, 2, 3].slice(0, tier).map((n) => text.get(`item.tl-1.hint.${n}`)));
      expect(item.canHint).toBe(tier < 3);
    }
    expect(model.requestHint('tl-1')).toBe(false);
  });

  it('a locked item shows as locked and offers no hint; no view carries a count', () => {
    const { store, model, advance } = setup();
    model.tick();
    advance(barkDurationMs(narrationOf('s2-timeline')));
    model.tick();
    advance(BANNER_MS);
    model.tick();
    store.update((s) => {
      let n = s;
      for (const [slot, ids] of Object.entries(TIMELINE_EXPECTED) as [string, readonly string[]][]) n = applyGameAction(n, { t: 'timeline/pin', slotId: slot, recordId: ids[0]! }, ctx).state;
      return n;
    });
    // s2-origin: narrate and introduce, then look at its tracker.
    model.tick();
    advance(barkDurationMs(narrationOf('s2-origin')));
    model.tick();
    advance(BANNER_MS);
    const v = model.tick();
    expect(v.tracker?.items.map((i) => [i.id, i.status, i.canHint])).toEqual([
      ['or-1', 'open', true],
      ['or-2', 'locked', false],
    ]);
    expect(JSON.stringify(v)).not.toMatch(/\d+\s*\/\s*\d+/);
  });

  it('an item untouched for the idle time is highlighted, and a change in what it watches resets that', () => {
    const { store, model, advance } = setup();
    model.tick();
    advance(barkDurationMs(narrationOf('s2-timeline')));
    model.tick();
    advance(BANNER_MS);
    expect(model.tick().tracker!.items[0]!.idle).toBe(false);
    advance(60_000);
    expect(model.tick().tracker!.items[0]!.idle).toBe(true);
    expect(store.getState().game.hints).toEqual({}); // highlighted, never opened
    store.update((s) => applyGameAction(s, { t: 'timeline/pin', slotId: 'execution', recordId: 'ev-sec-592-payload' }, ctx).state);
    expect(model.tick().tracker!.items[0]!.idle).toBe(false);
  });
});
