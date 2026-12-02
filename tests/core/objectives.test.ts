import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { CHECKPOINT_FLAG, applyCheckpoint, resolveCheckpoint } from '../../src/core/checkpoint';
import { applyGameAction, type GameAction } from '../../src/core/game-actions';
import { defaultGameState, type GameState, type Tag } from '../../src/core/game-state';
import { bindObjectives } from '../../src/core/objectives/bind';
import { activeObjective, evaluate, itemStatus, markIntroduced, pendingIntro, readerOf } from '../../src/core/objectives/engine';
import { IDLE_HINT_MS, idleItems, openHint, openedHintKeys, openedTier, refreshActivity } from '../../src/core/objectives/hints';
import type { ObjectiveDef } from '../../src/core/objectives/types';
import { decodeSave, encodeSave } from '../../src/core/save';
import { applySim } from '../../src/core/sim/kernel';
import type { SimAction } from '../../src/core/sim/actions';
import { simStep } from '../../src/core/sim/step';
import { createStore, deepFreeze } from '../../src/core/store';
import { CHECKPOINTS } from '../../src/game/checkpoints';
import { DISCOVERY } from '../../src/game/stage2/discoveries';
import { ALL_ITEMS, OBJECTIVES } from '../../src/game/stage2/objectives';
import { OVERWRITTEN_PHOTOS, PLANTED, REQUIRED, TRAP_DOCUMENTS } from '../../src/game/stage2/salvage';
import { STAGE2_RULES } from '../../src/game/stage2/rules';
import { seedStage2Sim } from '../../src/game/stage2/sim-seed';
import * as story from '../../src/game/stage2/story';
import { arbGameState, arbSimAction } from '../support/arb-state';
import { fcOpts } from '../support/fc';

const baseline = seedStage2Sim();
const ctx = { now: 1_000, examiner: 'A. Reyes (IR analyst)' };
const ev = (s: GameState) => evaluate(OBJECTIVES, s, CHECKPOINTS);

const jumpTo = (id: string) => {
  const r = resolveCheckpoint(CHECKPOINTS, id);
  if (!r.ok) throw new Error('resolve ' + id);
  return applyCheckpoint(defaultGameState(), r.value, { baseline, rules: STAGE2_RULES });
};
const startAt = (id: string) => ev(jumpTo(id));

const doGame = (s: GameState, a: GameAction) => {
  const out = applyGameAction(s, a, ctx);
  if (!out.result.ok) throw new Error(`${a.t}: ${out.result.reason}`);
  return ev(out.state);
};
const doSim = (s: GameState, a: SimAction) => {
  const out = applySim(s, a, STAGE2_RULES);
  if (!out.result.ok) throw new Error(`${a.t}: ${out.result.reason}`);
  return ev(out.state);
};
/** Record what the bridge will report about volume paths (stage2 design: `GameState.game.watch`). */
const doWatch = (s: GameState, facts: Record<string, boolean>) =>
  ev({ ...s, game: { ...s.game, watch: { ...s.game.watch, ...Object.fromEntries(Object.entries(facts).map(([p, exists]) => [p, { exists }])) } } });

const objectivesOf = (s: GameState) => s.game.objectives;
const checkpointOf = (s: GameState) => s.flags[CHECKPOINT_FLAG];
const activeIndex = (s: GameState) => {
  const a = s.game.objectives.active;
  return a === null ? OBJECTIVES.length : OBJECTIVES.findIndex((o) => o.id === a);
};
const checkpointOrder = (s: GameState) => CHECKPOINTS.find((c) => c.id === s.flags[CHECKPOINT_FLAG])?.order ?? -1;

/** Progress never goes back (stage2 Req 2.3): latches, completed objectives, the active objective and the checkpoint. */
function expectMonotone(prev: GameState, next: GameState) {
  for (const k of Object.keys(prev.game.objectives.itemDone)) expect(next.game.objectives.itemDone[k], `item ${k} stays done`).toBe(true);
  for (const k of Object.keys(prev.game.objectives.done)) expect(next.game.objectives.done[k], `objective ${k} stays complete`).toBe(true);
  expect(activeIndex(next)).toBeGreaterThanOrEqual(activeIndex(prev));
  expect(checkpointOrder(next)).toBeGreaterThanOrEqual(checkpointOrder(prev));
}

const binaryPath = (role: string) => (story.BINARIES as readonly { role: string; path: string }[]).filter((b) => b.role === role).map((b) => b.path);
const watchPaths = (itemId: string) => ALL_ITEMS.find((i) => i.id === itemId)!.watchPaths!;

describe('evaluate', () => {
  it('a fresh game has the first objective active, with nothing done and no checkpoint reached', () => {
    const s = ev({ ...defaultGameState(), sim: baseline });
    expect(objectivesOf(s).active).toBe('s2-isolate');
    expect(objectivesOf(s).done).toEqual({});
    expect(checkpointOf(s)).toBeUndefined();
  });

  it('at the Safe Mode start, the Phase 1 objectives are complete by their checkpoint and the timeline is active', () => {
    const s = startAt('s2-safe-mode');
    expect(Object.keys(objectivesOf(s).done).sort()).toEqual(['s2-isolate', 's2-safe-mode']);
    expect(Object.keys(objectivesOf(s).itemDone).sort()).toEqual(['iso-1', 'safe-1']);
    expect(objectivesOf(s).active).toBe('s2-timeline');
    expect(checkpointOf(s)).toBe('s2-safe-mode'); // already there: reach does not move it
  });

  it('the Phase 1 predicates are true in the sim at that checkpoint, not only implied by the flag', () => {
    const s = jumpTo('s2-safe-mode');
    const read = readerOf(s);
    expect(ALL_ITEMS.find((i) => i.id === 'iso-1')!.done(read)).toBe(true);
    expect(ALL_ITEMS.find((i) => i.id === 'safe-1')!.done(read)).toBe(true);
  });

  it('a jump to a later checkpoint completes every earlier objective', () => {
    const s = startAt('s2-eradicate');
    expect(OBJECTIVES.filter((o) => objectivesOf(s).done[o.id]).map((o) => o.id)).toEqual([
      's2-isolate', 's2-safe-mode', 's2-timeline', 's2-origin', 's2-persistence', 's2-salvage', 's2-eradicate',
    ]);
    expect(objectivesOf(s).active).toBe('s2-restore');
    expect(checkpointOf(s)).toBe('s2-eradicate');
  });

  it('returns the same state when nothing changes, so running it twice is a no-op (S2-P2)', () => {
    const once = startAt('s2-safe-mode');
    expect(ev(once)).toBe(once);
    expect(evaluate([], once, CHECKPOINTS)).toMatchObject({ game: { objectives: { active: null } } });
  });

  it('opening a window or having a row on screen never completes an item (Req 2.1)', () => {
    let s = startAt('s2-safe-mode');
    // Inspecting a file and selecting things are not judgements: only a tag with the right content tabs counts.
    s = doGame(s, { t: 'timeline/pin', slotId: 'execution', recordId: 'ev-sec-592-payload' });
    s = doGame(s, { t: 'evidence/inspect', fileId: 'file-stager-bat', tab: 'text' });
    expect(objectivesOf(s).itemDone['tl-1']).toBeUndefined();
    expect(objectivesOf(s).active).toBe('s2-timeline');
  });

  it('a predicate that throws counts as not done and is reported', () => {
    const problems: string[] = [];
    const broken: ObjectiveDef = {
      id: 'x-broken',
      checkpoint: 's2-timeline',
      text: { title: 't', narration: 'n' },
      items: [{ id: 'x-1', kind: 'single', watches: [], done: () => { throw new Error('boom'); }, text: { goal: 'g', hints: ['a', 'b', 'c'] } }],
    };
    // A checkpoint with an order the game has not reached, so the objective is evaluated, not implied.
    const s = evaluate([broken], { ...defaultGameState(), sim: baseline }, CHECKPOINTS, { onError: (id) => problems.push(id) });
    expect(problems).toEqual(['x-1']);
    expect(objectivesOf(s).active).toBe('x-broken');
  });

  it('every item of every objective can be done by the judgements and facts the game offers (the playthrough below)', () => {
    expect(ALL_ITEMS.length).toBeGreaterThanOrEqual(40);
  });
});

describe('a full playthrough of Stage 2 from the Safe Mode start', () => {
  it('completes all ten objectives in order, each through the judgements and facts its items ask for', () => {
    let s = startAt('s2-safe-mode');
    const G = (a: GameAction) => {
      const n = doGame(s, a);
      expectMonotone(s, n);
      s = n;
    };
    const S = (a: SimAction) => {
      const n = doSim(s, a);
      expectMonotone(s, n);
      s = n;
    };
    const W = (facts: Record<string, boolean>) => {
      const n = doWatch(s, facts);
      expectMonotone(s, n);
      s = n;
    };
    const discover = (id: string) => G({ t: 'discover', id, via: 'playthrough' });
    const phase = (active: string | null, checkpoint: string) => {
      expect(objectivesOf(s).active, `active after ${checkpoint}`).toBe(active);
      expect(checkpointOf(s), `checkpoint after ${checkpoint}`).toBe(checkpoint);
    };

    // 2.1 Rebuild what happened: one wrong record in a slot keeps the item open.
    const slots = Object.entries(story.TIMELINE_EXPECTED) as [string, readonly string[]][];
    const [lastSlot, lastIds] = slots.at(-1)!;
    for (const [slot, ids] of slots.slice(0, -1)) G({ t: 'timeline/pin', slotId: slot, recordId: ids[0]! });
    G({ t: 'timeline/pin', slotId: lastSlot, recordId: 'ev-sys-6008-old' });
    expect(objectivesOf(s).active).toBe('s2-timeline');
    G({ t: 'timeline/pin', slotId: lastSlot, recordId: lastIds[0]! });
    phase('s2-origin', 's2-timeline');

    // 2.2 Origin: the payload's tag alone is not enough while the stager item is open (dependency).
    G({ t: 'evidence/inspect', fileId: 'file-payload-exe', tab: 'hex' });
    G({ t: 'evidence/tag', fileId: 'file-payload-exe', tag: 'evidence' });
    expect(objectivesOf(s).itemDone['or-2']).toBeUndefined();
    G({ t: 'evidence/inspect', fileId: 'file-stager-bat', tab: 'text' });
    G({ t: 'evidence/tag', fileId: 'file-stager-bat', tag: 'evidence' });
    phase('s2-persistence', 's2-origin');

    // 2.3 Persistence: every discovery, with one held back.
    const discoveries = [
      DISCOVERY.processesChecked,
      ...(story.TASKS as readonly { discovery: string }[]).map((t) => t.discovery),
      ...(story.SERVICES as readonly { discovery: string }[]).map((t) => t.discovery),
      story.REGISTRY_ITEMS.run.discovery,
      story.REGISTRY_ITEMS.ifeo.discovery,
      story.REGISTRY_ITEMS.bootExecute.discovery,
      story.ROGUE_ACCOUNT.discovery,
      story.POISONED_HOSTS.discovery,
      ...(story.BACKDOOR_RULES as readonly { discovery: string }[]).map((r) => r.discovery),
    ];
    for (const id of discoveries.slice(0, -1)) discover(id);
    expect(objectivesOf(s).active).toBe('s2-persistence');
    discover(discoveries.at(-1)!);
    phase('s2-salvage', 's2-persistence');

    // 2.4 Salvage: a legitimate file quarantined blocks the objective until it is put right.
    discover(DISCOVERY.diskSourceAdded);
    for (const id of OVERWRITTEN_PHOTOS) G({ t: 'evidence/stage-clean', fileId: id });
    for (const id of REQUIRED) G({ t: 'evidence/tag', fileId: id, tag: 'restore' });
    for (const id of PLANTED.slice(0, -1)) G({ t: 'evidence/tag', fileId: id, tag: 'evidence' });
    G({ t: 'evidence/tag', fileId: 'doc-contacts', tag: 'quarantine' });
    G({ t: 'evidence/tag', fileId: PLANTED.at(-1)!, tag: 'quarantine' });
    expect(objectivesOf(s).active).toBe('s2-salvage');
    G({ t: 'evidence/tag', fileId: 'doc-contacts', tag: 'restore' });
    phase('s2-eradicate', 's2-salvage');

    // 3 Eradicate: the sample comes first, and the dropped programs need their attributes cleared.
    const [stager] = binaryPath('stager');
    const [payload] = binaryPath('payload');
    const dropped = binaryPath('dropped');
    expect(applySim(s, { t: 'binary/delete', path: payload! }, STAGE2_RULES).result).toMatchObject({ ok: false, code: 'evidence-not-kept' });
    S({ t: 'sample/keep', path: stager! });
    S({ t: 'sample/keep', path: payload! });
    expect(objectivesOf(s).itemDone['er-1']).toBe(true);
    S({ t: 'binary/delete', path: stager! });
    S({ t: 'binary/delete', path: payload! });
    expect(objectivesOf(s).itemDone['er-2']).toBe(true);
    for (const p of dropped) expect(applySim(s, { t: 'binary/delete', path: p }, STAGE2_RULES).result).toMatchObject({ ok: false, code: 'protected-attrs' });
    for (const p of dropped) S({ t: 'binary/attrib', path: p, readonly: false, system: false, hidden: false });
    for (const p of dropped) S({ t: 'binary/delete', path: p });
    for (const t of story.TASKS as readonly { name: string }[]) S({ t: 'task/delete', name: t.name });
    for (const svc of story.SERVICES as readonly { name: string }[]) S({ t: 'service/delete', name: svc.name });
    S({ t: 'reg/delete-value', key: story.RUN_KEY, name: story.REGISTRY_ITEMS.run.name });
    S({ t: 'reg/delete-value', key: story.IFEO_KEY, name: story.REGISTRY_ITEMS.ifeo.name });
    S({ t: 'reg/delete-entry', key: story.SESSION_MANAGER_KEY, name: story.REGISTRY_ITEMS.bootExecute.name, entry: story.REGISTRY_ITEMS.bootExecute.entry });
    S({ t: 'account/delete', name: story.ROGUE_ACCOUNT.name });
    S({ t: 'hosts/set-from-text', text: story.BASE_HOSTS_TEXT });
    S({ t: 'fw/set', on: true });
    for (const r of story.BACKDOOR_RULES as readonly { id: string }[]) S({ t: 'fw/delete-rule', id: r.id });
    for (const id of TRAP_DOCUMENTS) G({ t: 'evidence/tag', fileId: id, tag: 'quarantine' });
    expect(objectivesOf(s).active).toBe('s2-eradicate');
    for (const id of TRAP_DOCUMENTS) G({ t: 'evidence/stage-clean', fileId: id });
    phase('s2-restore', 's2-eradicate');

    // 3 Restore: the repair check waits for the unlock (dependency); volume facts come from the bridge.
    discover(DISCOVERY.backupHashVerified);
    S({ t: 'repair/sfc' });
    S({ t: 'repair/chkdsk' });
    S({ t: 'repair/bootrec' });
    expect(objectivesOf(s).itemDone['re-4']).toBeUndefined();
    expect(simStep(s.sim, { t: 'repair/unlock-dir', path: s.sim.damage.lockedDirs[0]! }).result.ok).toBe(false); // ownership first
    for (const dir of s.sim.damage.lockedDirs) S({ t: 'repair/take-ownership', path: dir });
    for (const dir of s.sim.damage.lockedDirs) S({ t: 'repair/unlock-dir', path: dir });
    expect(objectivesOf(s).itemDone['re-3']).toBe(true);
    expect(objectivesOf(s).itemDone['re-4']).toBe(true);
    W(Object.fromEntries(watchPaths('re-2').map((p) => [p, true])));
    W(Object.fromEntries(watchPaths('re-5').map((p) => [p, false])));
    W(Object.fromEntries(watchPaths('re-6').map((p) => [p, true])));
    expect(objectivesOf(s).active).toBe('s2-restore');
    W(Object.fromEntries(watchPaths('re-7').map((p) => [p, false])));
    phase('s2-recover', 's2-restore');

    // 4 Recover.
    W(Object.fromEntries(watchPaths('rc-1').map((p) => [p, true])));
    S({ t: 'db/import', file: 'C:/Recovered/db_clean.sql' });
    S({ t: 'db/drop-user', user: 'backup', host: '%' });
    S({ t: 'db/set-password', user: 'root', host: 'localhost' });
    S({ t: 'db/set-password', user: 'wpuser', host: 'localhost' });
    S({ t: 'db/wp-password', login: 'admin' });
    discover(DISCOVERY.wpKeysRotated);
    expect(objectivesOf(s).active).toBe('s2-recover');
    discover(DISCOVERY.netstatClean);
    phase('s2-close', 's2-recover');

    // 5 Close: the report needs every field, a lesson and a submit.
    for (const field of ['who', 'what', 'where', 'why', 'how'] as const) G({ t: 'report/set-field', field, value: `${field} text` });
    G({ t: 'report/add-lesson', text: 'Alert on failed backups' });
    discover(DISCOVERY.siteVerified);
    expect(objectivesOf(s).active).toBe('s2-close');
    G({ t: 'report/submit' });
    phase(null, 's2-close');

    expect(Object.keys(objectivesOf(s).done).sort()).toEqual(OBJECTIVES.map((o) => o.id).sort());
    expect(Object.keys(objectivesOf(s).itemDone).sort()).toEqual(ALL_ITEMS.map((i) => i.id).sort());
    expect(ev(s)).toBe(s);
    expect(activeObjective(OBJECTIVES, s)).toBeNull();
  });
});

describe('introduction order (Req 1.1, 1.2)', () => {
  it('narration first, then the banner, then nothing; the banner cannot come first', () => {
    let s = startAt('s2-safe-mode');
    expect(pendingIntro(OBJECTIVES, s)).toEqual({ objectiveId: 's2-timeline', step: 'narration' });
    expect(markIntroduced(s, 's2-timeline', 'banner')).toBe(s);
    s = markIntroduced(s, 's2-timeline', 'narration');
    expect(pendingIntro(OBJECTIVES, s)).toEqual({ objectiveId: 's2-timeline', step: 'banner' });
    s = markIntroduced(s, 's2-timeline', 'banner');
    expect(pendingIntro(OBJECTIVES, s)).toBeNull();
    expect(markIntroduced(s, 's2-timeline', 'banner')).toBe(s);
  });

  it('survives a save and a reload, so nothing is replayed', () => {
    let s = startAt('s2-safe-mode');
    s = markIntroduced(markIntroduced(s, 's2-timeline', 'narration'), 's2-timeline', 'banner');
    const decoded = decodeSave(encodeSave(s, 0));
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    const reloaded = ev({ ...defaultGameState(), ...decoded.value.state, sim: baseline });
    expect(pendingIntro(OBJECTIVES, reloaded)).toBeNull();
    expect(objectivesOf(reloaded).active).toBe('s2-timeline');
  });

  it('the next objective is introduced from its own start, after the previous one completes', () => {
    let s = startAt('s2-safe-mode');
    s = markIntroduced(markIntroduced(s, 's2-timeline', 'narration'), 's2-timeline', 'banner');
    const slots = Object.entries(story.TIMELINE_EXPECTED) as [string, readonly string[]][];
    for (const [slot, ids] of slots) s = doGame(s, { t: 'timeline/pin', slotId: slot, recordId: ids[0]! });
    expect(pendingIntro(OBJECTIVES, s)).toEqual({ objectiveId: 's2-origin', step: 'narration' });
  });
});

describe('hints (stage2 Req 4)', () => {
  it('each use opens the next tier of that item only, up to three, and opened tiers stay readable', () => {
    let s = startAt('s2-safe-mode');
    const tl = ALL_ITEMS.find((i) => i.id === 'tl-1')!;
    expect(openedTier(s, 'tl-1')).toBe(0);
    expect(openedHintKeys(tl, s)).toEqual([]);
    for (const tier of [1, 2, 3] as const) {
      const r = openHint(OBJECTIVES, s, 'tl-1');
      expect(r).toMatchObject({ ok: true, tier });
      s = r.state;
      expect(openedTier(s, 'tl-1')).toBe(tier);
      expect(openedHintKeys(tl, s)).toEqual(tl.text.hints.slice(0, tier));
    }
    const again = openHint(OBJECTIVES, s, 'tl-1');
    expect(again).toMatchObject({ ok: false, reason: 'all-open' });
    expect(again.state).toBe(s);
    expect(Object.keys(s.game.hints)).toEqual(['tl-1']); // no other item was touched
  });

  it('refuses an unknown item, an inactive one, a locked one and a finished one', () => {
    const s = startAt('s2-timeline'); // origin is active: or-1 open, or-2 locked
    expect(openHint(OBJECTIVES, s, 'nope')).toMatchObject({ ok: false, reason: 'unknown-item' });
    expect(openHint(OBJECTIVES, s, 'pe-1')).toMatchObject({ ok: false, reason: 'not-available' }); // a later objective
    expect(openHint(OBJECTIVES, s, 'or-2')).toMatchObject({ ok: false, reason: 'not-available' }); // locked
    expect(openHint(OBJECTIVES, s, 'tl-1')).toMatchObject({ ok: false, reason: 'not-available' }); // done
    expect(itemStatus(OBJECTIVES, s, 'or-1')).toBe('open');
    expect(itemStatus(OBJECTIVES, s, 'or-2')).toBe('locked');
    expect(itemStatus(OBJECTIVES, s, 'tl-1')).toBe('done');
    expect(itemStatus(OBJECTIVES, s, 'pe-1')).toBe('inactive');
    expect(itemStatus(OBJECTIVES, s, 'nope')).toBeNull();
    expect(openHint(OBJECTIVES, s, 'or-1')).toMatchObject({ ok: true, tier: 1 });
  });

  it('idle items: open, with a tier left, and unchanged for the idle time; nothing is opened by it', () => {
    let s = startAt('s2-timeline');
    const last = { 'or-1': 0, 'or-2': 0 };
    expect(IDLE_HINT_MS).toBe(4 * 60_000);
    expect(idleItems(OBJECTIVES, s, last, IDLE_HINT_MS - 1)).toEqual([]);
    expect(idleItems(OBJECTIVES, s, last, IDLE_HINT_MS)).toEqual(['or-1']); // or-2 is locked
    expect(idleItems(OBJECTIVES, s, {}, IDLE_HINT_MS * 10)).toEqual([]); // never seen: not idle
    expect(idleItems(OBJECTIVES, s, last, 5_000, 5_000)).toEqual(['or-1']);
    expect(s.game.hints).toEqual({});
    for (let i = 0; i < 3; i++) s = openHint(OBJECTIVES, s, 'or-1').state;
    expect(idleItems(OBJECTIVES, s, last, IDLE_HINT_MS)).toEqual([]); // nothing left to give
    expect(idleItems([], s, last, IDLE_HINT_MS)).toEqual([]);
  });

  it('the idle clock restarts when a watched selector changes, not when an unrelated one does', () => {
    const s0 = startAt('s2-timeline');
    let last = refreshActivity(OBJECTIVES, s0, s0, {}, 100);
    expect(last).toEqual({ 'or-1': 100 }); // or-2 is locked and not stamped
    expect(refreshActivity(OBJECTIVES, s0, s0, last, 200)).toBe(last);
    const unrelated = doGame(s0, { t: 'report/set-field', field: 'who', value: 'x' });
    expect(refreshActivity(OBJECTIVES, s0, unrelated, last, 300)).toBe(last);
    const watched = doGame(s0, { t: 'evidence/inspect', fileId: 'file-stager-bat', tab: 'text' });
    last = refreshActivity(OBJECTIVES, s0, watched, last, 400);
    expect(last['or-1']).toBe(400);
  });
});

describe('binding the engine to the store', () => {
  it('progress follows every update, and unbinding stops it', () => {
    const store = createStore<GameState>(jumpTo('s2-safe-mode'), { freeze: true });
    let notifications = 0;
    store.subscribe(() => (notifications += 1));
    const off = bindObjectives(store, OBJECTIVES, CHECKPOINTS);
    expect(store.getState().game.objectives.active).toBe('s2-timeline');
    const before = notifications;
    const slots = Object.entries(story.TIMELINE_EXPECTED) as [string, readonly string[]][];
    for (const [slot, ids] of slots) store.update((s) => applyGameAction(s, { t: 'timeline/pin', slotId: slot, recordId: ids[0]! }, ctx).state);
    expect(store.getState().game.objectives.active).toBe('s2-origin');
    expect(checkpointOf(store.getState())).toBe('s2-timeline');
    // Each pin is one update; completing the objective adds one settle step, not a loop.
    expect(notifications - before).toBeLessThanOrEqual(slots.length + 3);
    off();
    store.update((s) => applyGameAction(s, { t: 'evidence/inspect', fileId: 'file-stager-bat', tab: 'text' }, ctx).state);
    store.update((s) => applyGameAction(s, { t: 'evidence/tag', fileId: 'file-stager-bat', tag: 'evidence' }, ctx).state);
    expect(store.getState().game.objectives.itemDone['or-1']).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------------------------------------
// Properties

const eventIds = [...Object.values(story.TIMELINE_EXPECTED).flat(), 'ev-sec-624-helpdesk', 'ev-sys-6008-old', 'ev-sys-7045-av-update', 'ev-sec-592-cmd'];
const slotIds = Object.keys(story.TIMELINE_EXPECTED);
const fileIds = [...PLANTED, ...REQUIRED.slice(0, 6), ...TRAP_DOCUMENTS, ...OVERWRITTEN_PHOTOS, 'del-ssn'];
const allDiscoveries = [
  ...Object.values(DISCOVERY),
  ...(story.TASKS as readonly { discovery: string }[]).map((t) => t.discovery),
  ...(story.SERVICES as readonly { discovery: string }[]).map((t) => t.discovery),
  story.REGISTRY_ITEMS.run.discovery,
  story.ROGUE_ACCOUNT.discovery,
];
const arbGameAction: fc.Arbitrary<GameAction> = fc.oneof(
  fc.tuple(fc.constantFrom(...slotIds), fc.constantFrom(...eventIds)).map(([slotId, recordId]): GameAction => ({ t: 'timeline/pin', slotId, recordId })),
  fc.constantFrom(...slotIds).map((slotId): GameAction => ({ t: 'timeline/unpin', slotId })),
  fc.tuple(fc.constantFrom(...fileIds), fc.constantFrom<Tag>('restore', 'quarantine', 'evidence')).map(([fileId, tag]): GameAction => ({ t: 'evidence/tag', fileId, tag })),
  fc.constantFrom(...fileIds).map((fileId): GameAction => ({ t: 'evidence/untag', fileId })),
  fc.constantFrom(...fileIds).map((fileId): GameAction => ({ t: 'evidence/stage-clean', fileId })),
  fc.tuple(fc.constantFrom(...fileIds), fc.constantFrom<'hex' | 'text'>('hex', 'text')).map(([fileId, tab]): GameAction => ({ t: 'evidence/inspect', fileId, tab })),
  fc.constantFrom(...allDiscoveries).map((id): GameAction => ({ t: 'discover', id, via: 'property' })),
  fc.string({ maxLength: 8 }).map((value): GameAction => ({ t: 'report/set-field', field: 'who', value })),
);
type Step = { kind: 'game'; a: GameAction } | { kind: 'sim'; a: SimAction } | { kind: 'hint'; itemId: string };
const arbStep: fc.Arbitrary<Step> = fc.oneof(
  { weight: 5, arbitrary: arbGameAction.map((a): Step => ({ kind: 'game', a })) },
  { weight: 3, arbitrary: arbSimAction.map((a): Step => ({ kind: 'sim', a })) },
  { weight: 1, arbitrary: fc.constantFrom(...ALL_ITEMS.map((i) => i.id)).map((itemId): Step => ({ kind: 'hint', itemId })) },
);
const stepOf = (s: GameState, step: Step): GameState => {
  if (step.kind === 'game') return ev(applyGameAction(s, step.a, ctx).state);
  if (step.kind === 'sim') return ev(applySim(s, step.a, STAGE2_RULES).state);
  return openHint(OBJECTIVES, s, step.itemId).state;
};

describe('properties (S2-P1 to S2-P5)', () => {
  it('S2-P1: whatever the player does, nothing that was done is undone and the game never moves backward', () => {
    fc.assert(
      fc.property(fc.constantFrom('s2-safe-mode', 's2-timeline', 's2-salvage'), fc.array(arbStep, { maxLength: 40 }), (start, steps) => {
        let s = startAt(start);
        for (const step of steps) {
          const next = stepOf(s, step);
          expectMonotone(s, next);
          s = next;
        }
      }),
      fcOpts,
    );
  });

  it('S2-P2: evaluate is idempotent, on play states and on arbitrary valid states', () => {
    fc.assert(
      fc.property(fc.array(arbStep, { maxLength: 25 }), (steps) => {
        let s = startAt('s2-safe-mode');
        for (const step of steps) {
          s = stepOf(s, step);
          expect(ev(s)).toBe(s);
        }
      }),
      fcOpts,
    );
    fc.assert(
      fc.property(arbGameState, (state) => {
        const once = ev(state);
        expect(ev(once)).toBe(once);
      }),
      fcOpts,
    );
  });

  it('S2-P3: predicates are pure functions of the selectors: total, boolean, repeatable, and they never change state', () => {
    fc.assert(
      fc.property(arbGameState, (state) => {
        const frozen = deepFreeze(state);
        const read = readerOf(frozen);
        for (const item of ALL_ITEMS) {
          const first = item.done(read);
          expect(typeof first, item.id).toBe('boolean');
          expect(item.done(read), item.id).toBe(first);
        }
        expect(() => ev(frozen)).not.toThrow();
      }),
      fcOpts,
    );
  });

  it('S2-P4: a set item is done exactly when the correct set is complete and holds no wrong choice', () => {
    const item = (id: string) => ALL_ITEMS.find((i) => i.id === id)!;
    const base = startAt('s2-safe-mode');

    // sa-2: every required file tagged Restore and no planted file tagged Restore.
    const universe = [...REQUIRED, ...PLANTED];
    const arbTagChange = fc.constantFrom<Tag | null>(null, 'restore', 'quarantine', 'evidence');
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.constantFrom(...universe), arbTagChange), { maxLength: 4 }), (changes) => {
        const tags: Record<string, Tag> = { ...Object.fromEntries(REQUIRED.map((id) => [id, 'restore' as Tag])) };
        for (const [id, tag] of changes) {
          if (tag === null) delete tags[id];
          else tags[id] = tag;
        }
        const s = { ...base, game: { ...base.game, judgements: { ...base.game.judgements, tags } } };
        const expected = REQUIRED.every((id) => tags[id] === 'restore') && PLANTED.every((id) => tags[id] !== 'restore');
        expect(item('sa-2').done(readerOf(s))).toBe(expected);
      }),
      fcOpts,
    );

    // tl-1: each of the six slots holds an accepted record.
    const accepted = story.TIMELINE_EXPECTED as unknown as Record<string, readonly string[]>;
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.constantFrom(...slotIds), fc.constantFrom<string | null>(null, ...eventIds)), { maxLength: 4 }), (changes) => {
        const pins: Record<string, string> = Object.fromEntries(slotIds.map((slot) => [slot, accepted[slot]![0]!]));
        for (const [slot, record] of changes) {
          if (record === null) delete pins[slot];
          else pins[slot] = record;
        }
        const s = { ...base, game: { ...base.game, judgements: { ...base.game.judgements, pins } } };
        expect(item('tl-1').done(readerOf(s))).toBe(slotIds.every((slot) => accepted[slot]!.includes(pins[slot] ?? '')));
      }),
      fcOpts,
    );

    // sa-3: every planted file set aside with a custody record, and no other file quarantined.
    fc.assert(
      fc.property(
        fc.subarray(PLANTED as string[]),
        fc.subarray(PLANTED as string[]),
        fc.constantFrom<string | null>(null, 'doc-contacts', 'pic-team', 'doc-q4'),
        (withoutCustody, restored, quarantinedOther) => {
          const tags: Record<string, Tag> = Object.fromEntries(PLANTED.map((id) => [id, 'evidence' as Tag]));
          for (const id of restored) tags[id] = 'restore';
          if (quarantinedOther) tags[quarantinedOther] = 'quarantine';
          const custody = PLANTED.filter((id) => !withoutCustody.includes(id)).map((id) => ({ who: 'w', whenMs: 1, action: 'Evidence', fileId: id, fileName: id, filePath: '', note: '' }));
          const s = { ...base, game: { ...base.game, judgements: { ...base.game.judgements, tags, custody } } };
          const expected =
            PLANTED.every((id) => (tags[id] === 'evidence' || tags[id] === 'quarantine') && custody.some((c) => c.fileId === id)) &&
            Object.entries(tags).every(([id, tag]) => tag !== 'quarantine' || PLANTED.includes(id) || TRAP_DOCUMENTS.includes(id));
          expect(item('sa-3').done(readerOf(s))).toBe(expected);
        },
      ),
      fcOpts,
    );
  });

  it('S2-P5: a hint tier opens one step at a time, never goes back, and only the hint action changes it', () => {
    fc.assert(
      fc.property(fc.array(arbStep, { maxLength: 50 }), (steps) => {
        let s = startAt('s2-safe-mode');
        for (const step of steps) {
          const next = stepOf(s, step);
          if (step.kind !== 'hint') expect(next.game.hints, `${step.kind} left hints alone`).toBe(s.game.hints);
          for (const [id, tier] of Object.entries(next.game.hints)) {
            const was = openedTier(s, id);
            expect(tier, id).toBeGreaterThanOrEqual(was);
            expect(tier - was, id).toBeLessThanOrEqual(1);
            expect(tier, id).toBeLessThanOrEqual(3);
          }
          s = next;
        }
      }),
      fcOpts,
    );
  });
});
