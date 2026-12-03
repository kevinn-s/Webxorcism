import { describe, expect, it } from 'vitest';
import { DEFAULT_BOOT_CONFIG as CFG } from '../../src/core/boot';
import { createBus } from '../../src/core/bus';
import { applyCheckpoint, resolveCheckpoint } from '../../src/core/checkpoint';
import type { SeraEvents } from '../../src/core/events';
import { defaultGameState, type GameState } from '../../src/core/game-state';
import { evaluate } from '../../src/core/objectives/engine';
import { createSimKernel } from '../../src/core/sim/kernel';
import { createStore } from '../../src/core/store';
import { BOOT_ATTEMPT_FLAG, BOOT_TICK_MS, createBootRuntime, type BootView } from '../../src/game/boot/boot-runtime';
import { BOOT_TEXT, bootText } from '../../src/game/boot/text';
import { CHECKPOINTS, END_OF_STAGE1_FLAGS } from '../../src/game/checkpoints';
import { OBJECTIVES } from '../../src/game/stage2/objectives';
import { STAGE2_RULES } from '../../src/game/stage2/rules';
import { seedStage2Sim } from '../../src/game/stage2/sim-seed';

function setup(initial?: GameState) {
  const base = initial ?? { ...defaultGameState(), sim: seedStage2Sim(), flags: { ...END_OF_STAGE1_FLAGS } };
  const store = createStore<GameState>(base, { freeze: true });
  const bus = createBus<SeraEvents>({ onError: (e) => { throw e; } });
  const kernel = createSimKernel({ store, bus, rules: STAGE2_RULES });
  let now = 0;
  let pending: (() => void) | null = null;
  const views: (BootView | null)[] = [];
  let reloads = 0;
  const runtime = createBootRuntime({
    store,
    kernel,
    now: () => now,
    timers: { set: (fn) => ((pending = fn), 1), clear: () => void (pending = null) },
    handlers: { render: (v) => views.push(v), beep: () => undefined, reloadDesktop: () => void (reloads += 1) },
  });
  const advance = (ms: number) => {
    for (let t = 0; t < ms; t += BOOT_TICK_MS) {
      now += BOOT_TICK_MS;
      const fn = pending;
      pending = null;
      fn?.();
    }
  };
  const press = (k: string) => {
    runtime.key(k, true);
    runtime.key(k, false);
  };
  const objectives = () => evaluate(OBJECTIVES, store.getState(), CHECKPOINTS).game.objectives;
  return { store, runtime, views, advance, press, reloads: () => reloads, objectives, screen: () => runtime.state()?.screen ?? null };
}

describe('the boot loop on the game', () => {
  it('waits until Stage 1 is over, and does nothing in a booted machine', () => {
    const before = setup({ ...defaultGameState(), sim: seedStage2Sim() });
    expect(before.runtime.state()).toBeNull();
    before.store.update((s) => ({ ...s, flags: { ...s.flags, ...END_OF_STAGE1_FLAGS } }));
    expect(before.screen()).toBe('off'); // the end of the haunting starts it
    const booted = resolveCheckpoint(CHECKPOINTS, 's2-safe-mode');
    const state = applyCheckpoint(defaultGameState(), booted.ok ? booted.value : (null as never), { baseline: seedStage2Sim(), rules: STAGE2_RULES });
    expect(setup(state).runtime.state()).toBeNull();
  });

  it('plays the whole Phase 1 and the two objectives complete from play', () => {
    const t = setup();
    t.press('p'); // the LAN cable is still in
    expect(t.store.getState().sim.power).toBe('off');
    expect(t.views.at(-1)?.state.notice).toBe('lan-plugged');
    t.press('l');
    expect(t.store.getState().sim.network.link.plugged).toBe(false);
    t.press('p');
    expect(t.store.getState().sim.power).toBe('on');
    expect(t.store.getState().sim.lanAtPowerOn).toBe('unplugged');
    expect(t.objectives().done['s2-isolate']).toBe(true);
    t.press('F8'); // too early in the story: nothing happens
    t.advance(CFG.f8PromptMs + CFG.cursedLogoMs + 200);
    expect(t.screen()).toBe('hang');
    expect(t.store.getState().sim.bootMode).toBeNull();

    t.runtime.key('p', true);
    t.advance(CFG.holdMs + 200);
    t.runtime.key('p', false);
    expect(t.screen()).toBe('off');
    expect(t.store.getState().sim.power).toBe('off');
    expect(t.store.getState().flags[BOOT_ATTEMPT_FLAG]).toBe(1);

    t.press('p');
    t.press('F8');
    expect(t.screen()).toBe('menu');
    t.press('Enter');
    expect(t.screen()).toBe('safe-logo');
    expect(t.reloads()).toBe(1);
    t.advance(CFG.safeLogoMs + 200);
    const s = t.store.getState().sim;
    expect(s.power).toBe('on');
    expect(s.bootMode).toBe('safe');
    expect(s.processes.some((p) => p.source !== null)).toBe(false); // Safe Mode starts no autostart
    expect(t.runtime.state()).toBeNull();
    expect(t.views.at(-1)).toBeNull(); // the screen is taken down
    expect(t.objectives().done['s2-safe-mode']).toBe(true);
    expect(t.objectives().active).toBe('s2-timeline');
  });

  it('a reload in the middle keeps the attempt: F8 works on the second boot after a reload', () => {
    const t = setup();
    t.press('l');
    t.press('p');
    t.advance(CFG.f8PromptMs + CFG.cursedLogoMs + 200);
    t.runtime.key('p', true);
    t.advance(CFG.holdMs + 200);
    const reloaded = setup(t.store.getState());
    expect(reloaded.screen()).toBe('off');
    reloaded.press('p');
    reloaded.press('F8');
    expect(reloaded.screen()).toBe('menu');
  });

  it('a reload while the machine hangs comes back in the hang', () => {
    const t = setup();
    t.press('l');
    t.press('p');
    t.advance(CFG.f8PromptMs + CFG.cursedLogoMs + 200);
    expect(setup(t.store.getState()).screen()).toBe('hang');
  });

  it('every boot text key is used, and none holds markup', () => {
    const used = ['f8.prompt', 'menu.title', 'menu.select', 'menu.help', 'menu.enter', 'keys.lan.unplug', 'keys.lan.plug', 'keys.power.on', 'keys.power.hold', 'lan.state.plugged', 'lan.state.unplugged', 'notice.lan-plugged', 'menu.item.safe', 'menu.item.safe-network', 'menu.item.boot-log', 'menu.item.last-known', 'menu.item.normal'];
    expect(Object.keys(BOOT_TEXT).sort()).toEqual([...used].sort());
    for (const k of used) expect(bootText(k)).not.toMatch(/<[a-z/]/i);
    expect(() => bootText('nope')).toThrow();
  });
});
