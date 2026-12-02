import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HAUNTING_CONFIG as CFG,
  PHASES,
  glitchAt,
  hauntingStep,
  initialHauntingState,
  popupInterval,
  resumeHaunting,
  type HauntingConfig,
  type HauntingEffect,
  type HauntingEvent,
  type HauntingState,
} from '../../src/game/stage1/haunting';
import { fcOpts } from '../support/fc';

const rank = (s: HauntingState) => PHASES.indexOf(s.phase);

/** Run events in order, collecting every effect with the time it came out. */
function run(events: readonly HauntingEvent[], cfg: HauntingConfig = CFG, start: HauntingState = initialHauntingState()) {
  let state = start;
  const log: { at: number; effect: HauntingEffect }[] = [];
  const states: HauntingState[] = [state];
  for (const ev of events) {
    const out = hauntingStep(state, ev, cfg);
    state = out.state;
    states.push(state);
    for (const effect of out.effects) log.push({ at: 'now' in ev ? ev.now : -1, effect });
  }
  return { state, log, states };
}
const ticks = (from: number, to: number, dt = 100): HauntingEvent[] => Array.from({ length: Math.floor((to - from) / dt) + 1 }, (_, i) => ({ t: 'tick', now: from + i * dt }));
const effectsOf = (log: { at: number; effect: HauntingEffect }[], t: HauntingEffect['t']) => log.filter((l) => l.effect.t === t);
const startReply: HauntingEvent = { t: 'reply-shown', now: 0 };

describe('the whole sequence, on an injected clock', () => {
  const full = run([startReply, ...ticks(0, 120000)]);

  it('goes calm, reply, climax, wipe, lockout, done, in that order, and ends done', () => {
    expect(full.state.phase).toBe('done');
    const seen = [...new Set(full.states.map((s) => s.phase))];
    expect(seen).toEqual(['calm', 'reply', 'climax', 'wipe', 'lockout', 'done']);
  });

  it('waits for the reply before anything happens', () => {
    const idle = run(ticks(0, 200000));
    expect(idle.log).toEqual([]);
    expect(idle.state.phase).toBe('calm');
  });

  it('the first fork comes replyDelayMs after the reply, and the pop-ups after popupStartMs', () => {
    expect(effectsOf(full.log, 'spawn')[0]!.at).toBe(CFG.replyDelayMs);
    expect(effectsOf(full.log, 'popup')[0]!.at).toBe(CFG.replyDelayMs + CFG.popupStartMs);
  });

  it('forks never exceed the cap, and reach it', () => {
    const total = effectsOf(full.log, 'spawn').reduce((n, l) => n + (l.effect as { count: number }).count, 0);
    expect(total).toBe(CFG.spawnCap);
  });

  it('pop-ups come faster and faster', () => {
    const times = effectsOf(full.log, 'popup').map((l) => l.at);
    const gaps = times.slice(1).map((t, i) => t - times[i]!);
    expect(gaps[0]).toBeGreaterThan(gaps[gaps.length - 1]!);
    expect(popupInterval(0, CFG)).toBe(CFG.popupIntervalStartMs);
    expect(popupInterval(CFG.climaxMs, CFG)).toBe(CFG.popupIntervalEndMs);
  });

  it('the lockout order is: Start and Shutdown vanish, then the wipe, then the damage, then input dies', () => {
    const order: string[] = full.log.map((l) => l.effect.t as string).filter((t: string) => (['hide-start', 'hide-shutdown', 'wipe-step', 'damage', 'block-input', 'qta-prompt', 'power-off', 'done'] as string[]).includes(t));
    const first = (t: string) => order.indexOf(t);
    expect(first('hide-start')).toBeLessThan(first('wipe-step'));
    expect(first('wipe-step')).toBeLessThan(first('damage'));
    expect(first('damage')).toBeLessThan(first('block-input'));
    expect(first('block-input')).toBeLessThan(first('qta-prompt'));
    expect(order.at(-2)).toBe('power-off');
    expect(order.at(-1)).toBe('done');
    expect(effectsOf(full.log, 'wipe-step').map((l) => (l.effect as { step: number }).step)).toEqual(Array.from({ length: CFG.wipeSteps }, (_, i) => i + 1));
    expect(effectsOf(full.log, 'damage')).toHaveLength(1);
  });

  it('with nobody touching the key, the PC turns off 60 seconds after the lockout starts', () => {
    const lockoutAt = CFG.replyDelayMs + CFG.climaxMs + CFG.wipeSteps * CFG.wipeStepMs;
    expect(effectsOf(full.log, 'power-off')).toHaveLength(1);
    expect(effectsOf(full.log, 'power-off')[0]!.at).toBe(lockoutAt + CFG.qtaTimeoutMs);
  });

  it('the glitch only rises during the climax and the wipe, and never leaves 0 to 1', () => {
    const g = effectsOf(full.log, 'glitch').map((l) => (l.effect as { intensity: number }).intensity);
    expect(g.every((x) => x >= 0 && x <= 1)).toBe(true);
    const beforeLockout = g.slice(0, -1);
    expect([...beforeLockout].sort((a, b) => a - b)).toEqual(beforeLockout);
    expect(g.at(-1)).toBe(CFG.glitchLockout);
  });
});

describe('S1-P1: phases only advance', () => {
  const arbEvents = fc.array(
    fc.oneof(
      fc.integer({ min: 0, max: 40000 }).map((dt): HauntingEvent => ({ t: 'tick', now: dt })),
      fc.constant<HauntingEvent>({ t: 'popup-closed' }),
      fc.record({ down: fc.boolean(), key: fc.constantFrom(' ', 'a'), now: fc.integer({ min: 0, max: 400000 }) }).map((k): HauntingEvent => ({ t: 'key', ...k })),
      fc.integer({ min: 0, max: 400000 }).map((now): HauntingEvent => ({ t: 'reply-shown', now })),
    ),
    { maxLength: 60 },
  );

  it('whatever the events, the phase never goes back, and ticks arriving in time order always finish', () => {
    fc.assert(
      fc.property(arbEvents, (events) => {
        const out = run(events);
        for (let i = 1; i < out.states.length; i++) expect(rank(out.states[i]!)).toBeGreaterThanOrEqual(rank(out.states[i - 1]!));
      }),
      fcOpts,
    );
  });

  it('one late tick catches the whole sequence up without looping forever', () => {
    const out = run([startReply, { t: 'tick', now: 10_000_000 }]);
    expect(out.state.phase).toBe('done');
    expect(effectsOf(out.log, 'power-off')).toHaveLength(1);
    const forked = effectsOf(out.log, 'spawn').reduce((n, l) => n + (l.effect as { count: number }).count, 0);
    expect(forked).toBeLessThanOrEqual(CFG.spawnCap);
  });
});

describe('S1-P2: the QTA', () => {
  const lockoutAt = CFG.replyDelayMs + CFG.climaxMs + CFG.wipeSteps * CFG.wipeStepMs;
  const inLockout = () => {
    const r = resumeHaunting('lockout', 1000);
    return { state: r.state, t0: 1000 };
  };

  it('holding the key for the hold time powers off; the timeout is not needed', () => {
    const { state, t0 } = inLockout();
    const out = run([{ t: 'key', down: true, key: ' ', now: t0 }, ...ticks(t0, t0 + CFG.qtaHoldMs)], CFG, state);
    expect(out.state.phase).toBe('done');
    expect(effectsOf(out.log, 'power-off')).toHaveLength(1);
    expect(out.log.at(-1)!.at).toBe(t0 + CFG.qtaHoldMs);
  });

  it('releasing early resets the progress, and the hold must start again', () => {
    const { state, t0 } = inLockout();
    const out = run([{ t: 'key', down: true, key: ' ', now: t0 }, ...ticks(t0, t0 + 2000), { t: 'key', down: false, key: ' ', now: t0 + 2000 }, ...ticks(t0 + 2100, t0 + 5000)], CFG, state);
    expect(out.state.phase).toBe('lockout');
    expect(out.state.progress).toBe(0);
    const progress = effectsOf(out.log, 'qta-progress').map((l) => (l.effect as { progress: number }).progress);
    expect(Math.max(...progress)).toBeGreaterThan(0.5);
    expect(progress.at(-1)).toBe(0);
  });

  it('key repeat does not restart the hold, and another key does nothing', () => {
    const { state, t0 } = inLockout();
    const out = run([{ t: 'key', down: true, key: ' ', now: t0 }, { t: 'key', down: true, key: ' ', now: t0 + 1500 }, { t: 'key', down: true, key: 'a', now: t0 + 1600 }, ...ticks(t0, t0 + CFG.qtaHoldMs)], CFG, state);
    expect(out.state.phase).toBe('done');
    const none = run([{ t: 'key', down: true, key: 'a', now: t0 }, ...ticks(t0, t0 + 10000)], CFG, state);
    expect(none.state.phase).toBe('lockout');
  });

  it('success and timeout end the same way: same final state apart from the clock, same closing effects', () => {
    const { state, t0 } = inLockout();
    const held = run([{ t: 'key', down: true, key: ' ', now: t0 }, ...ticks(t0, t0 + CFG.qtaHoldMs)], CFG, state);
    const waited = run(ticks(t0, t0 + CFG.qtaTimeoutMs), CFG, state);
    expect({ ...held.state, since: 0 }).toEqual({ ...waited.state, since: 0, progress: held.state.progress, holdSince: null });
    expect(held.log.slice(-2).map((l) => l.effect)).toEqual([{ t: 'power-off' }, { t: 'done' }]);
    expect(waited.log.slice(-2).map((l) => l.effect)).toEqual([{ t: 'power-off' }, { t: 'done' }]);
    expect(waited.log.at(-1)!.at).toBe(t0 + CFG.qtaTimeoutMs);
  });

  it('keys before the lockout are ignored, and nothing happens after done', () => {
    const early = run([startReply, { t: 'key', down: true, key: ' ', now: 10 }, ...ticks(0, 5000)]);
    expect(early.states.every((s) => s.holdSince === null)).toBe(true);
    const done = run([startReply, ...ticks(0, lockoutAt + CFG.qtaTimeoutMs + 100), ...ticks(lockoutAt + CFG.qtaTimeoutMs + 200, lockoutAt + CFG.qtaTimeoutMs + 5000)]);
    expect(effectsOf(done.log, 'power-off')).toHaveLength(1);
  });
});

describe('S1-P3: caps', () => {
  it('open pop-ups never exceed the cap however the player closes them, and a closed one makes room', () => {
    const arbClose = fc.array(fc.integer({ min: 0, max: 3 }), { minLength: 40, maxLength: 40 });
    fc.assert(
      fc.property(arbClose, (closes) => {
        let state = resumeHaunting('climax', 0).state;
        let open = 0;
        let maxOpen = 0;
        closes.forEach((c, i) => {
          const out = hauntingStep(state, { t: 'tick', now: i * 600 }, CFG);
          state = out.state;
          open += out.effects.filter((e) => e.t === 'popup').length;
          for (let k = 0; k < c && open > 0; k++) {
            state = hauntingStep(state, { t: 'popup-closed' }, CFG).state;
            open -= 1;
          }
          maxOpen = Math.max(maxOpen, open);
          expect(state.popupsOpen).toBe(open);
        });
        expect(maxOpen).toBeLessThanOrEqual(CFG.popupMaxOpen);
      }),
      fcOpts,
    );
  });

  it('with a small cap and nobody closing, the pop-ups stop at the cap', () => {
    const cfg = { ...CFG, popupMaxOpen: 5 };
    const out = run([...ticks(0, 100000, 50)], cfg, resumeHaunting('climax', 0, cfg).state);
    expect(effectsOf(out.log, 'popup')).toHaveLength(5);
  });
});

describe('S1-P4: determinism and resume', () => {
  it('the same events give the same effects', () => {
    const events = [startReply, ...ticks(0, 60000, 137)];
    expect(run(events).log).toEqual(run(events).log);
  });

  it('a stage jump into the lockout shows the same screen as getting there', () => {
    const resumed = resumeHaunting('lockout', 5000);
    expect(resumed.effects.map((e) => e.t)).toEqual(['hide-start', 'hide-shutdown', 'glitch', 'block-input', 'qta-prompt']);
    const full = run([startReply, ...ticks(0, 60000)]);
    const reached = full.log.map((l) => l.effect.t);
    for (const t of ['hide-start', 'hide-shutdown', 'block-input', 'qta-prompt']) expect(reached).toContain(t);
  });

  it('resuming in the climax or the wipe continues from there', () => {
    const climax = run(ticks(0, CFG.climaxMs + CFG.wipeSteps * CFG.wipeStepMs + 100), CFG, resumeHaunting('climax', 0).state);
    expect(climax.state.phase).toBe('lockout');
    const wipe = run(ticks(0, CFG.wipeSteps * CFG.wipeStepMs + 100), CFG, resumeHaunting('wipe', 0).state);
    expect(wipe.state.phase).toBe('lockout');
    expect(effectsOf(wipe.log, 'spawn')).toEqual([]); // the helper is already at its cap in the wipe
  });

  it('glitchAt follows the phases', () => {
    const climax = resumeHaunting('climax', 0).state;
    expect(glitchAt(climax, 0, CFG)).toBe(CFG.glitchStart);
    expect(glitchAt(climax, CFG.climaxMs, CFG)).toBe(CFG.glitchClimaxEnd);
    expect(glitchAt(initialHauntingState(), 0, CFG)).toBe(0);
  });
});
