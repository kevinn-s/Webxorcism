import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createBarkQueue, planBark, type Bark } from '../../src/core/barks';
import { BARK_MIN_GAP_MS } from '../../src/core/barks/types';
import { createBus } from '../../src/core/bus';
import type { SeraEvents } from '../../src/core/events';
import { defaultGameState, type GameState } from '../../src/core/game-state';
import { createStore } from '../../src/core/store';
import { BARK_INDEX, EXPECTED_PINS, barkEventForAction, barkEventForSim, createBarkController } from '../../src/game/stage2/bark-runtime';
import { BARKS, GENERIC_BARKS, NEUTRAL_BARK_KEYS } from '../../src/game/stage2/barks';
import { seedStage2Sim } from '../../src/game/stage2/sim-seed';
import { fcOpts } from '../support/fc';

describe('planBark (stage2 Req 5.1 to 5.5)', () => {
  const plan = (ev: Parameters<typeof planBark>[0]) => planBark(ev, EXPECTED_PINS, BARK_INDEX);

  it('a pin into its accepted slot is right; the same record in a wrong slot is wrong', () => {
    const right = plan({ action: 'pin', record: 'ev-sec-528-attacker', slotId: 'initial-access' });
    expect(right).toMatchObject({ outcome: 'right', key: 'bark.pin.initial-access.right', neutral: false });
    const wrong = plan({ action: 'pin', record: 'ev-sec-528-attacker', slotId: 'execution' });
    expect(wrong).toMatchObject({ outcome: 'wrong', key: 'bark.pin.initial-access.wrong' });
  });

  it('a decoy pinned anywhere is wrong and falls back to the generic neutral pin line', () => {
    const b = plan({ action: 'pin', record: 'ev-sys-6008-old', slotId: 'wiper-shutdown' });
    expect(b).toMatchObject({ outcome: 'wrong', key: 'bark.generic.pin.wrong', neutral: true });
  });

  it('tagging a planted file Evidence is right; Restore is wrong; both are scripted', () => {
    expect(plan({ action: 'tag', record: 'file-stager-bat', detail: 'evidence' })).toMatchObject({ outcome: 'right', key: 'bark.tag.stager.right', neutral: false });
    expect(plan({ action: 'tag', record: 'file-stager-bat', detail: 'restore' })).toMatchObject({ outcome: 'wrong', key: 'bark.tag.stager.wrong' });
    expect(plan({ action: 'tag', record: 'up-header', detail: 'quarantine' })).toMatchObject({ key: 'bark.tag.disguised-image.right' });
  });

  it('the trap documents read as ordinary on Restore and uneasy on Quarantine', () => {
    expect(plan({ action: 'tag', record: 'doc-q4', detail: 'restore' })).toMatchObject({ outcome: 'right', key: 'bark.tag.trap-restore.right', neutral: false });
    expect(plan({ action: 'tag', record: 'doc-q4', detail: 'quarantine' })).toMatchObject({ key: 'bark.tag.trap-q4.right' });
    expect(plan({ action: 'tag', record: 'doc-invoice-batch', detail: 'quarantine' })).toMatchObject({ key: 'bark.tag.trap-invoice.right' });
  });

  it('tagging a legitimate file has no scripted bark, so it gets a neutral line', () => {
    const b = plan({ action: 'tag', record: 'doc-contacts', detail: 'restore' });
    expect(b).toMatchObject({ outcome: 'wrong', key: 'bark.generic.tag.wrong', neutral: true });
  });

  it('a real discovery is uneasy; an unscripted discovery is neutral', () => {
    expect(plan({ action: 'discover', record: 'task:NetInterfaceCheck' })).toMatchObject({ outcome: 'right', key: 'bark.discover.task-netinterface.right' });
    expect(plan({ action: 'discover', record: 'scan:processes' })).toMatchObject({ outcome: 'wrong', key: 'bark.generic.discover.wrong', neutral: true });
  });

  it('sim and deny events map to their scripted lines', () => {
    expect(plan({ action: 'sim', record: 'net/set-lan', detail: 'unplugged' })).toMatchObject({ outcome: 'right', key: 'bark.sim.lan-unplugged.right' });
    expect(plan({ action: 'sim', record: 'power/on' })).toMatchObject({ outcome: 'wrong', key: 'bark.sim.power-on.wrong', neutral: false });
    expect(plan({ action: 'denied', record: 'evidence-not-kept' })).toMatchObject({ key: 'bark.denied.evidence-not-kept.wrong' });
  });

  it('an action with no scripted and no generic fallback plans nothing', () => {
    expect(plan({ action: 'sim', record: 'reg/delete-value' })).toBeNull(); // no scripted sim entry, no generic sim
    expect(plan({ action: 'nonsense', record: 'x' })).toBeNull();
  });

  it('every scripted and generic key the planner can return exists in the bark index', () => {
    const keys = new Set([...BARKS.map((b) => b.key), ...GENERIC_BARKS.map((g) => g.key), ...NEUTRAL_BARK_KEYS]);
    for (const slot of Object.keys(EXPECTED_PINS)) {
      for (const rec of EXPECTED_PINS[slot]!) {
        const b = plan({ action: 'pin', record: rec, slotId: slot })!;
        expect(keys.has(b.key), b.key).toBe(true);
      }
    }
  });
});

describe('the bark queue (Property S2-P6)', () => {
  const arbBark: fc.Arbitrary<Bark> = fc.record({
    action: fc.constantFrom('pin', 'tag', 'discover'),
    record: fc.constantFrom('a', 'b', 'c'),
    outcome: fc.constantFrom('right' as const, 'wrong' as const),
    key: fc.constantFrom('k1', 'k2', 'k3'),
    neutral: fc.boolean(),
  });
  type Step = { gap: number; op: { t: 'push'; bark: Bark } | { t: 'poll' } | { t: 'narration'; active: boolean } };
  const arbStep: fc.Arbitrary<Step> = fc.record({
    gap: fc.integer({ min: 0, max: 5000 }),
    op: fc.oneof(
      { weight: 3, arbitrary: arbBark.map((bark) => ({ t: 'push' as const, bark })) },
      { weight: 3, arbitrary: fc.constant({ t: 'poll' as const }) },
      { weight: 1, arbitrary: fc.boolean().map((active) => ({ t: 'narration' as const, active })) },
    ),
  });

  it('respects the gap, dedupe window, single pending and narration gate for any sequence', () => {
    fc.assert(
      fc.property(fc.array(arbStep, { maxLength: 80 }), fc.constantFrom(1000, 2500), fc.constantFrom(5000, 30000), (steps, minGapMs, dedupeMs) => {
        const q = createBarkQueue({ minGapMs, dedupeMs, neutral: ['n1', 'n2', 'n3', 'n4'] });
        let now = 0;
        let narration = false;
        let lastShownAt: number | null = null;
        const lastByKey = new Map<string, number>();
        for (const step of steps) {
          now += step.gap;
          if (step.op.t === 'narration') {
            narration = step.op.active;
            q.setNarration(narration);
          } else if (step.op.t === 'push') {
            q.push(step.op.bark, now);
          } else {
            const shown = q.poll(now);
            if (shown) {
              expect(narration, 'never shown while narration is active').toBe(false);
              if (lastShownAt !== null) expect(now - lastShownAt, 'gap between shown barks').toBeGreaterThanOrEqual(minGapMs);
              const dk = `${shown.action}|${shown.record}|${shown.outcome}`;
              const prev = lastByKey.get(dk);
              if (prev !== undefined) expect(now - prev, 'same bark not repeated inside the dedupe window').toBeGreaterThanOrEqual(dedupeMs);
              lastByKey.set(dk, now);
              lastShownAt = now;
            }
          }
          expect(q.pendingCount(), 'at most one pending').toBeLessThanOrEqual(1);
        }
      }),
      fcOpts,
    );
  });

  it('drops a duplicate within the dedupe window, keeps it after', () => {
    const q = createBarkQueue({ minGapMs: 1000, dedupeMs: 10000 });
    const bark: Bark = { action: 'tag', record: 'x', outcome: 'right', key: 'k', neutral: false };
    q.push(bark, 0);
    expect(q.poll(0)).toMatchObject({ key: 'k' });
    q.push(bark, 5000);
    expect(q.poll(5000)).toBeNull(); // dropped at push: same bark within 10s
    q.push(bark, 11000);
    expect(q.poll(11000)).toMatchObject({ key: 'k' }); // window passed
  });

  it('a newer push replaces an older pending one, and the gap holds', () => {
    const q = createBarkQueue({ minGapMs: 2500, dedupeMs: 30000 });
    q.push({ action: 'tag', record: 'a', outcome: 'right', key: 'ka', neutral: false }, 0);
    expect(q.poll(0)).toMatchObject({ key: 'ka' });
    q.push({ action: 'tag', record: 'b', outcome: 'right', key: 'kb', neutral: false }, 500);
    q.push({ action: 'tag', record: 'c', outcome: 'right', key: 'kc', neutral: false }, 1000);
    expect(q.poll(1000)).toBeNull(); // within the 2500 gap
    expect(q.poll(2500)).toMatchObject({ key: 'kc' }); // the newer push won
  });

  it('rotates neutral barks so repeated wrong actions do not read identically', () => {
    const q = createBarkQueue({ minGapMs: 0, dedupeMs: 0, neutral: ['n1', 'n2', 'n3', 'n4'] });
    const shown: string[] = [];
    for (let i = 0; i < 5; i++) {
      q.push({ action: 'tag', record: `r${i}`, outcome: 'wrong', key: 'bark.generic.tag.wrong', neutral: true }, i);
      const s = q.poll(i);
      if (s) shown.push(s.key);
    }
    expect(shown).toEqual(['n1', 'n2', 'n3', 'n4', 'n1']);
  });

  it('holds a bark while narration shows, then releases it', () => {
    const q = createBarkQueue({ minGapMs: 0, dedupeMs: 30000 });
    q.setNarration(true);
    q.push({ action: 'pin', record: 'a', outcome: 'right', key: 'k', neutral: false }, 0);
    expect(q.poll(10)).toBeNull();
    q.setNarration(false);
    expect(q.poll(20)).toMatchObject({ key: 'k' });
  });
});

describe('the bark controller wires the bus to the queue', () => {
  function setup() {
    const store = createStore<GameState>({ ...defaultGameState(), sim: seedStage2Sim() }, { freeze: true });
    const bus = createBus<SeraEvents>({ onError: () => { } });
    let now = 0;
    const controller = createBarkController({ bus, store, now: () => now });
    return { store, bus, controller, setNow: (t: number) => (now = t) };
  }

  it('a right pin from game:action becomes an uneasy bark; pacing applies across events', () => {
    const { bus, controller, setNow } = setup();
    setNow(0);
    bus.emit('game:action', { action: { t: 'timeline/pin', slotId: 'initial-access', recordId: 'ev-sec-528-attacker' }, result: { ok: true, changed: true } });
    expect(controller.poll(0)).toMatchObject({ key: 'bark.pin.initial-access.right' });
    setNow(100);
    bus.emit('game:action', { action: { t: 'evidence/tag', fileId: 'file-payload-exe', tag: 'evidence' }, result: { ok: true, changed: true } });
    expect(controller.poll(100)).toBeNull(); // inside the gap
    expect(controller.poll(BARK_MIN_GAP_MS + 100)).toMatchObject({ key: 'bark.tag.payload.right' });
  });

  it('a sim:denied becomes the deny bark, and a refused game action makes none', () => {
    const { bus, controller } = setup();
    bus.emit('sim:denied', { type: 'binary/delete', reason: 'Access is denied.', code: 'evidence-not-kept' });
    expect(controller.poll(0)).toMatchObject({ key: 'bark.denied.evidence-not-kept.wrong' });
    bus.emit('game:action', { action: { t: 'evidence/tag', fileId: 'x', tag: 'restore' }, result: { ok: false, reason: 'no' } });
    expect(controller.poll(BARK_MIN_GAP_MS * 2)).toBeNull();
  });

  it('a LAN-unplug sim change reads from the store for its detail', () => {
    const { store, bus, controller } = setup();
    store.update((s) => ({ ...s, sim: { ...s.sim, network: { ...s.sim.network, link: { plugged: false } } } }));
    bus.emit('sim:changed', { type: 'net/set-lan' });
    expect(controller.poll(0)).toMatchObject({ key: 'bark.sim.lan-unplugged.right' });
  });

  it('narration from the controller blocks barks until it ends; dispose unsubscribes', () => {
    const { bus, controller } = setup();
    controller.setNarration(true);
    bus.emit('game:action', { action: { t: 'discover', id: 'port:1337', via: 'netpanel' }, result: { ok: true, changed: true } });
    expect(controller.poll(0)).toBeNull();
    controller.setNarration(false);
    expect(controller.poll(0)).toMatchObject({ key: 'bark.discover.ports.right' });
    controller.dispose();
    bus.emit('game:action', { action: { t: 'timeline/pin', slotId: 'execution', recordId: 'ev-sec-592-payload' }, result: { ok: true, changed: true } });
    expect(controller.poll(BARK_MIN_GAP_MS * 5)).toBeNull(); // no longer listening
  });

  it('maps only the actions that should bark', () => {
    expect(barkEventForAction({ t: 'evidence/untag', fileId: 'x' })).toBeNull();
    expect(barkEventForAction({ t: 'report/submit' })).toBeNull();
    expect(barkEventForAction({ t: 'log/flag', rowId: 'r1' })).toMatchObject({ action: 'flag', record: 'r1' });
    expect(barkEventForSim('boot', seedStage2Sim())).toMatchObject({ action: 'sim', record: 'boot' });
  });
});
