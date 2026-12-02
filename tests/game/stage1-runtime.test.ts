import { describe, expect, it } from 'vitest';
import { createGameBridge } from '../../src/bridge/game-bridge';
import { createBus } from '../../src/core/bus';
import type { SeraEvents } from '../../src/core/events';
import { defaultGameState, type GameState } from '../../src/core/game-state';
import { createSimKernel } from '../../src/core/sim/kernel';
import { createStore } from '../../src/core/store';
import { END_OF_STAGE1_FLAGS } from '../../src/game/checkpoints';
import { DEFAULT_HAUNTING_CONFIG as CFG } from '../../src/game/stage1/haunting';
import { HAUNTING_FLAG, TICK_MS, createHauntingRuntime, type HauntingHandlers } from '../../src/game/stage1/haunting-runtime';
import { replyId } from '../../src/game/stage1/commands/system';
import { seedStage1Sim } from '../../src/game/stage1/sim-seed';
import { STAGE2_RULES } from '../../src/game/stage2/rules';
import { seedStage2Sim } from '../../src/game/stage2/sim-seed';
import { replaySim } from '../../src/core/sim/step';

/** A manual clock: `advance(ms)` moves time forward and fires the runtime's timer once per TICK_MS. */
function setup(initial?: Partial<GameState>) {
  const store = createStore<GameState>({ ...defaultGameState(), sim: seedStage1Sim(), ...initial }, { freeze: true });
  const bus = createBus<SeraEvents>({ onError: (e) => { throw e; } });
  const kernel = createSimKernel({ store, bus, rules: STAGE2_RULES });
  const bridge = createGameBridge({ store, bus, now: () => 1, examiner: 'E', sim: kernel });
  let now = 0;
  let pending: (() => void) | null = null;
  const timers = { set: (fn: () => void) => ((pending = fn), 1), clear: () => void (pending = null) };
  const calls: string[] = [];
  const handlers: HauntingHandlers = {
    popup: (n) => calls.push(`popup:${n}`),
    glitch: (i) => calls.push(`glitch:${i}`),
    hideStart: () => calls.push('hideStart'),
    hideShutdown: () => calls.push('hideShutdown'),
    wipeStep: (s, of) => calls.push(`wipe:${s}/${of}`),
    blockInput: () => calls.push('block'),
    qtaPrompt: () => calls.push('prompt'),
    qtaProgress: (p) => calls.push(`progress:${p}`),
    powerOff: () => calls.push('powerOff'),
  };
  const runtime = createHauntingRuntime({ store, bus, kernel, now: () => now, handlers, timers });
  const advance = (ms: number) => {
    for (let t = 0; t < ms; t += TICK_MS) {
      now += TICK_MS;
      const fn = pending;
      pending = null;
      fn?.();
    }
  };
  const reply = () => bridge.dispatch({ t: 'discover', id: replyId(1), via: 'terminal:pkill' });
  return { store, bus, kernel, bridge, runtime, calls, advance, reply, now: () => now };
}

describe('the haunting on the live game', () => {
  it('does nothing until the malware has answered', () => {
    const t = setup();
    t.advance(60000);
    expect(t.runtime.phase()).toBe('calm');
    expect(t.calls).toEqual([]);
    expect(t.store.getState().sim.processes.length).toBe(seedStage1Sim().processes.length);
  });

  it('the first reply starts it; the helper forks in the sim up to the cap', () => {
    const t = setup();
    const before = t.store.getState().sim.processes.length;
    t.reply();
    expect(t.runtime.phase()).toBe('reply');
    t.advance(CFG.replyDelayMs + CFG.climaxMs);
    const grown = t.store.getState().sim.processes.length - before;
    expect(grown).toBe(CFG.spawnCap);
    expect(t.store.getState().sim.processes.filter((p) => p.name === 'apache_helper.exe')).toHaveLength(1 + CFG.spawnCap);
  });

  it('the whole sequence ends with the damage written, the power off and the end-of-Stage-1 facts set', () => {
    const t = setup();
    t.reply();
    t.advance(CFG.replyDelayMs + CFG.climaxMs + CFG.wipeSteps * CFG.wipeStepMs + 1000);
    expect(t.runtime.phase()).toBe('lockout');
    expect(t.store.getState().sim.damage.lockedDirs).toEqual(['C:/var/www/html', 'C:/srv/fileserver']);
    expect(t.store.getState().sim.power).toBe('on');
    t.runtime.key(true, ' ');
    t.advance(CFG.qtaHoldMs + 200);
    expect(t.runtime.phase()).toBe('done');
    const s = t.store.getState();
    expect(s.sim.power).toBe('off');
    expect(s.flags[HAUNTING_FLAG]).toBe('done');
    for (const [k, v] of Object.entries(END_OF_STAGE1_FLAGS)) expect(s.flags[k]).toBe(v);
  });

  it('with nobody pressing anything the PC turns off by itself 60 seconds into the lockout', () => {
    const t = setup();
    t.reply();
    t.advance(CFG.replyDelayMs + CFG.climaxMs + CFG.wipeSteps * CFG.wipeStepMs + CFG.qtaTimeoutMs + 500);
    expect(t.runtime.phase()).toBe('done');
    expect(t.store.getState().sim.power).toBe('off');
  });

  it('the handlers get the screen effects in order', () => {
    const t = setup();
    t.reply();
    t.advance(CFG.replyDelayMs + CFG.climaxMs + CFG.wipeSteps * CFG.wipeStepMs + 500);
    const at = (name: string) => t.calls.findIndex((c) => c.startsWith(name));
    expect(at('glitch')).toBeLessThan(at('hideStart'));
    expect(at('popup:0')).toBeGreaterThanOrEqual(0);
    expect(at('hideStart')).toBeLessThan(at('wipe:1/'));
    expect(at('wipe:1/')).toBeLessThan(at('block'));
    expect(at('block')).toBeLessThan(at('prompt'));
  });

  it('the screen goes dark when the power goes off, and not before', () => {
    const t = setup();
    t.reply();
    t.advance(CFG.replyDelayMs + CFG.climaxMs + CFG.wipeSteps * CFG.wipeStepMs + 1000);
    expect(t.calls).not.toContain('powerOff');
    t.runtime.key(true, ' ');
    t.advance(CFG.qtaHoldMs + 200);
    expect(t.calls.filter((c) => c === 'powerOff')).toHaveLength(1);
  });

  it('a closed pop-up frees a slot in the runner', () => {
    const t = setup();
    t.reply();
    t.advance(CFG.replyDelayMs + 20000);
    const shown = t.calls.filter((c) => c.startsWith('popup:')).length;
    expect(shown).toBeGreaterThan(5);
    t.runtime.popupClosed();
    t.runtime.popupClosed();
    expect(t.runtime.phase()).toBe('climax');
  });

  it('records progress in the save, and a reload resumes where it was instead of restarting', () => {
    const t = setup();
    t.reply();
    t.advance(CFG.replyDelayMs + 1000);
    expect(t.store.getState().flags[HAUNTING_FLAG]).toBe('climax');
    const reloaded = setup({ flags: t.store.getState().flags, game: t.store.getState().game, sim: t.store.getState().sim });
    expect(reloaded.runtime.phase()).toBe('climax');
    reloaded.advance(CFG.climaxMs + CFG.wipeSteps * CFG.wipeStepMs + 500);
    expect(reloaded.runtime.phase()).toBe('lockout');
  });

  it('a reload in the lockout shows the lockout again at once', () => {
    const t = setup({ flags: { [HAUNTING_FLAG]: 'lockout' } });
    expect(t.runtime.phase()).toBe('lockout');
    expect(t.calls).toEqual(['hideStart', 'hideShutdown', 'glitch:1', 'block', 'prompt']);
  });

  it('a jump straight to the lockout writes the wiper\'s damage, so Stage 2 has something to repair', () => {
    const t = setup({ flags: { [HAUNTING_FLAG]: 'lockout' } });
    expect(t.store.getState().sim.damage.lockedDirs).toEqual(['C:/var/www/html', 'C:/srv/fileserver']);
    expect(t.store.getState().sim.damage.bootSector).toBe(true);
  });

  it('the haunting never starts once Stage 1 is over: the reply is still recorded, nothing else happens (decision S1-1)', () => {
    const t = setup({ flags: { 'stage1:complete': true } });
    t.reply();
    t.advance(120000);
    expect(t.runtime.phase()).toBe('done');
    expect(t.calls).toEqual([]);
    expect(t.store.getState().sim.processes.length).toBe(seedStage1Sim().processes.length);
    expect(t.store.getState().game.discoveries[replyId(1)]).toBeDefined();
  });

  it('a finished haunting stays finished after a reload', () => {
    const t = setup({ flags: { [HAUNTING_FLAG]: 'done' } });
    t.advance(5000);
    expect(t.runtime.phase()).toBe('done');
    expect(t.calls).toEqual([]);
  });

  it('a reply recorded before the runtime started still starts it', () => {
    const base = setup();
    base.reply();
    const t = setup({ game: base.store.getState().game });
    expect(t.runtime.phase()).toBe('reply');
  });

  it('dispose stops the timer and the reply listener', () => {
    const t = setup();
    t.runtime.dispose();
    t.reply();
    t.advance(60000);
    expect(t.runtime.phase()).toBe('calm');
  });
});

describe('S1-P5: the end of Stage 1 is where Stage 2 starts', () => {
  it('the Stage 1 baseline, run to the end, equals the Stage 2 seed', () => {
    const t = setup();
    t.reply();
    t.advance(CFG.replyDelayMs + CFG.climaxMs + CFG.wipeSteps * CFG.wipeStepMs + 1000);
    t.runtime.key(true, ' ');
    t.advance(CFG.qtaHoldMs + 200);
    const end = t.store.getState().sim;
    // The fork is on the log but a power-off clears the process list, so the end state has none of the copies.
    expect(end).toEqual(seedStage2Sim());
  });

  it('replaying the saved log on the Stage 1 baseline gives the same end state', () => {
    const t = setup();
    t.reply();
    t.advance(CFG.replyDelayMs + CFG.climaxMs + CFG.wipeSteps * CFG.wipeStepMs + 1000);
    t.runtime.key(true, ' ');
    t.advance(CFG.qtaHoldMs + 200);
    const log = t.store.getState().simLog;
    expect(replaySim(seedStage1Sim(), log, STAGE2_RULES)).toEqual(t.store.getState().sim);
  });
});
