import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BOOT_MENU, BOOT_SCREENS, DEFAULT_BOOT_CONFIG as CFG, bootStep, initialBootState, type BootEffect, type BootEvent, type BootState } from '../../src/core/boot';
import { fcOpts } from '../support/fc';

const OFF = { power: 'off', bootMode: null } as const;

/** Run events, the LAN state following the set-lan effects, and collect every effect. */
function run(events: readonly BootEvent[], start: BootState = initialBootState(OFF, 0, 0), lan = true) {
  let state = start;
  let lanPlugged = lan;
  const effects: BootEffect[] = [];
  const screens: string[] = [state.screen];
  for (const ev of events) {
    const out = bootStep(state, ev, { lanPlugged }, CFG);
    state = out.state;
    for (const e of out.effects) {
      effects.push(e);
      if (e.t === 'set-lan') lanPlugged = e.plugged;
    }
    if (screens[screens.length - 1] !== state.screen) screens.push(state.screen);
  }
  return { state, effects, screens, lanPlugged };
}
const key = (k: string, now: number, down = true, repeat = false): BootEvent => ({ t: 'key', key: k, down, repeat, now });
const press = (k: string, now: number): BootEvent[] => [key(k, now), key(k, now + 50, false)];
const ticks = (from: number, to: number, dt = 100): BootEvent[] => Array.from({ length: Math.floor((to - from) / dt) + 1 }, (_, i) => ({ t: 'tick', now: from + i * dt }));
const types = (effects: readonly BootEffect[]) => effects.map((e) => e.t);

describe('the first power-on (it fails)', () => {
  it('the machine will not power on while the LAN cable is in, and says so', () => {
    const r = run([...press('p', 0)]);
    expect(r.state.screen).toBe('off');
    expect(r.state.notice).toBe('lan-plugged');
    expect(types(r.effects)).toEqual([]);
    expect(run([...press('p', 0), ...ticks(100, 3000)]).state.notice).toBeNull();
  });

  it('L toggles the cable; with it out, P powers on and the F8 prompt shows', () => {
    const r = run([...press('l', 0), ...press('P', 200)]);
    expect(r.effects).toEqual([{ t: 'set-lan', plugged: false }, { t: 'power-on' }]);
    expect(r.state.screen).toBe('f8-prompt');
    expect(run([...press('l', 0), ...press('l', 100)]).lanPlugged).toBe(true);
  });

  it('F8 does nothing the first time: the distorted logo, a beep, then the hang', () => {
    const r = run([...press('l', 0), ...press('p', 100), ...press('F8', 500), ...ticks(600, 100 + CFG.f8PromptMs + CFG.cursedLogoMs + 200)]);
    expect(r.screens).toEqual(['off', 'f8-prompt', 'cursed-logo', 'hang']);
    expect(types(r.effects)).toEqual(['set-lan', 'power-on', 'beep']);
  });

  it('holding P for 5 seconds in the hang powers the machine off and counts the attempt', () => {
    const hang = initialBootState({ power: 'on', bootMode: null }, 0, 0);
    expect(hang.screen).toBe('hang');
    const r = run([key('p', 1000), ...ticks(1000, 1000 + CFG.holdMs)], hang, false);
    expect(r.state.screen).toBe('off');
    expect(r.state.attempt).toBe(1);
    expect(r.effects).toEqual([{ t: 'power-off' }, { t: 'attempt', attempt: 1 }]);
  });

  it('letting go early resets the hold, and key repeat does not restart it', () => {
    const hang = initialBootState({ power: 'on', bootMode: null }, 0, 0);
    const early = run([key('p', 0), ...ticks(0, 3000), key('p', 3000, false), ...ticks(3100, 9000)], hang, false);
    expect(early.state.screen).toBe('hang');
    expect(early.state.holdProgress).toBe(0);
    const repeat = run([key('p', 0), key('p', 2000, true, true), ...ticks(0, CFG.holdMs)], hang, false);
    expect(repeat.state.screen).toBe('off');
  });
});

describe('the second power-on (Safe Mode)', () => {
  const second = () => initialBootState(OFF, 1, 0);

  it('F8 opens the Advanced Options menu; Safe Mode shows the clean logo, reloads the desktop, then boots Safe Mode', () => {
    const r = run([...press('p', 0), ...press('F8', 500), ...press('Enter', 1000), ...ticks(1100, 1000 + CFG.safeLogoMs)], second(), false);
    expect(r.screens).toEqual(['off', 'f8-prompt', 'menu', 'safe-logo', 'ready']);
    expect(types(r.effects)).toEqual(['power-on', 'reload-desktop', 'boot-safe']);
  });

  it('the arrows move the highlight and wrap; any other choice boots normally and hangs again', () => {
    const toMenu = [...press('p', 0), ...press('F8', 500)];
    expect(run([...toMenu, ...press('ArrowUp', 700)], second(), false).state.menuIndex).toBe(BOOT_MENU.length - 1);
    for (let i = 1; i < BOOT_MENU.length; i++) {
      const downs = Array.from({ length: i }, (_, k) => press('ArrowDown', 700 + k * 100)).flat();
      const r = run([...toMenu, ...downs, ...press('Enter', 2000), ...ticks(2100, 2000 + CFG.cursedLogoMs + 200)], second(), false);
      expect(r.state.screen, BOOT_MENU[i]).toBe('hang');
      expect(types(r.effects), BOOT_MENU[i]).toEqual(['power-on', 'beep']);
    }
  });

  it('without F8 the second boot fails too, and F8 after the prompt has gone does nothing', () => {
    const r = run([...press('p', 0), ...ticks(100, CFG.f8PromptMs + 200), ...press('F8', CFG.f8PromptMs + 300)], second(), false);
    expect(r.state.screen).toBe('cursed-logo');
  });
});

describe('B-P1: closure', () => {
  const arbEvent = fc.oneof(
    fc.record({ key: fc.constantFrom('p', 'P', 'l', 'F8', 'ArrowUp', 'ArrowDown', 'Enter', 'x'), down: fc.boolean(), repeat: fc.boolean(), now: fc.integer({ min: 0, max: 100000 }) }).map((k): BootEvent => ({ t: 'key', ...k })),
    fc.integer({ min: 0, max: 100000 }).map((now): BootEvent => ({ t: 'tick', now })),
  );

  it('the state is always valid, ready is reached only through the Safe Mode logo, and power and boot come in order', () => {
    fc.assert(
      fc.property(fc.array(arbEvent, { maxLength: 80 }), fc.boolean(), fc.integer({ min: 0, max: 3 }), (events, lan, attempt) => {
        const r = run(events, initialBootState(OFF, attempt, 0), lan);
        expect(BOOT_SCREENS).toContain(r.state.screen);
        expect(r.state.menuIndex).toBeGreaterThanOrEqual(0);
        expect(r.state.menuIndex).toBeLessThan(BOOT_MENU.length);
        if (r.screens.includes('ready')) expect(r.screens[r.screens.indexOf('ready') - 1]).toBe('safe-logo');
        // power-on and power-off alternate, starting with power-on; boot-safe comes after a power-on
        let on = false;
        for (const e of r.effects) {
          if (e.t === 'power-on') expect(on).toBe(false), (on = true);
          if (e.t === 'power-off') expect(on).toBe(true), (on = false);
          if (e.t === 'boot-safe') expect(on).toBe(true);
        }
      }),
      fcOpts,
    );
  });

  it('a reload starts from what the sim says', () => {
    expect(initialBootState(OFF, 2, 5).screen).toBe('off');
    expect(initialBootState(OFF, 2, 5).attempt).toBe(2);
    expect(initialBootState({ power: 'on', bootMode: null }, 0, 5).screen).toBe('hang');
    expect(initialBootState({ power: 'on', bootMode: 'safe' }, 0, 5).screen).toBe('ready');
    expect(initialBootState(OFF, -3, 0).attempt).toBe(0);
    expect(initialBootState(OFF, NaN, 0).attempt).toBe(0);
  });
});
