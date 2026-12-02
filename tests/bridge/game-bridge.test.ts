import { describe, expect, it } from 'vitest';
import { createBus } from '../../src/core/bus';
import type { SeraEvents } from '../../src/core/events';
import { defaultGameState, type GameState } from '../../src/core/game-state';
import { createStore } from '../../src/core/store';
import { createGameBridge, installGameBridge } from '../../src/bridge/game-bridge';
import { createSimKernel } from '../../src/core/sim/kernel';
import { STAGE2_RULES } from '../../src/game/stage2/rules';
import { seedStage2Sim } from '../../src/game/stage2/sim-seed';

function setup() {
  const store = createStore<GameState>(defaultGameState(), { freeze: true });
  const bus = createBus<SeraEvents>({ onError: () => {} });
  const removed: unknown[] = [];
  const bridge = createGameBridge({ store, bus, now: () => 7, examiner: 'Examiner', onListenerError: (e) => removed.push(e) });
  return { store, bus, bridge, removed };
}

describe('sys.game endProcess', () => {
  const withSim = () => {
    const store = createStore<GameState>({ ...defaultGameState(), sim: seedStage2Sim() }, { freeze: true });
    const bus = createBus<SeraEvents>({ onError: () => {} });
    const sim = createSimKernel({ store, bus, rules: STAGE2_RULES });
    sim.step({ t: 'power/on' });
    sim.step({ t: 'boot', mode: 'normal' });
    return { store, bridge: createGameBridge({ store, bus, now: () => 1, examiner: 'E', sim }) };
  };

  it('ends a user process through the sim and logs it', () => {
    const { store, bridge } = withSim();
    const pid = store.getState().sim.processes.find((p) => p.user === 'op')!.pid;
    expect(bridge.endProcess(pid)).toEqual({ ok: true });
    expect(store.getState().sim.processes.some((p) => p.pid === pid)).toBe(false);
    expect(store.getState().simLog.at(-1)).toEqual({ t: 'proc/end', pid, by: 'gui' });
  });

  it('returns the sim reason for a system process, and rejects bad input', () => {
    const { store, bridge } = withSim();
    expect(bridge.endProcess(4)).toEqual({ ok: false, reason: 'Access is denied.' });
    expect(bridge.endProcess(-1).ok).toBe(false);
    expect(bridge.endProcess(1.5).ok).toBe(false);
    expect(bridge.endProcess('4' as unknown as number).ok).toBe(false);
    expect(store.getState().sim.processes.some((p) => p.pid === 4)).toBe(true);
  });

  it('refuses without a sim kernel', () => {
    expect(setup().bridge.endProcess(4).ok).toBe(false);
  });
});

describe('sys.game bridge', () => {
  it('dispatch updates the store, emits game:action and returns a plain result', () => {
    const { store, bus, bridge } = setup();
    const events: string[] = [];
    bus.on('game:action', (e) => events.push(e.action.t));
    const res = bridge.dispatch({ t: 'evidence/tag', fileId: 'avatar-php', tag: 'evidence' });
    expect(res).toEqual({ ok: true, changed: true });
    expect(store.getState().game.judgements.tags).toEqual({ 'avatar-php': 'evidence' });
    expect(bridge.select('custody')).toHaveLength(1);
    expect(events).toEqual(['evidence/tag']);
  });

  it('refusals emit game:action-refused and leave the store alone', () => {
    const { store, bus, bridge } = setup();
    const reasons: string[] = [];
    bus.on('game:action-refused', (e) => reasons.push(e.reason));
    const before = store.getState();
    expect(bridge.dispatch({ t: 'evidence/tag-all' }).ok).toBe(false);
    expect(store.getState()).toBe(before);
    expect(reasons).toHaveLength(1);
  });

  it('select returns frozen slices and rejects unknown names', () => {
    const { bridge } = setup();
    bridge.dispatch({ t: 'timeline/pin', slotId: 'execution', recordId: 'ev-1' });
    const pins = bridge.select('pins') as Record<string, string>;
    expect(() => {
      pins.execution = 'ev-2';
    }).toThrow();
    expect(() => bridge.select('raw' as never)).toThrow(TypeError);
    expect(() => bridge.select('constructor' as never)).toThrow(TypeError);
  });

  it('subscribe reports the changed selectors; a throwing listener is removed', () => {
    const { bridge, removed } = setup();
    const seen: string[][] = [];
    bridge.subscribe((names) => seen.push([...names]));
    bridge.subscribe(() => {
      throw new Error('window closed');
    });
    bridge.dispatch({ t: 'log/flag', rowId: 'r1' });
    bridge.dispatch({ t: 'log/flag', rowId: 'r1' }); // no change, no notification
    bridge.dispatch({ t: 'discover', id: 'port:1337', via: 'netpanel' });
    expect(seen).toEqual([['logFlags'], ['discoveries']]);
    expect(removed).toHaveLength(1);
  });

  it('installGameBridge publishes a read-only sys.game', () => {
    const { bridge } = setup();
    const sys: Record<string, unknown> = {};
    installGameBridge(sys, bridge);
    expect(sys.game).toBe(bridge);
    expect(() => {
      'use strict';
      (sys as { game: unknown }).game = null;
    }).toThrow();
    expect(Object.isFrozen(bridge)).toBe(true);
  });
});
