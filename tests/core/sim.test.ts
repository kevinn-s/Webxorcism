import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createBus } from '../../src/core/bus';
import type { SeraEvents } from '../../src/core/events';
import { defaultGameState, type GameState } from '../../src/core/game-state';
import { decodeSave, encodeSave } from '../../src/core/save';
import { MAX_SIM_LOG, decodeSimLog, parseSimAction, type SimAction } from '../../src/core/sim/actions';
import { applySim, createSimKernel, hydrateSim } from '../../src/core/sim/kernel';
import { selectAutostarts } from '../../src/core/sim/select';
import { parseHosts, replaySim, simStep, type SimRule } from '../../src/core/sim/step';
import { createStore } from '../../src/core/store';
import { STAGE2_RULES } from '../../src/game/stage2/rules';
import { seedStage2Sim } from '../../src/game/stage2/sim-seed';
import { arbSimAction } from '../support/arb-state';
import { fcOpts } from '../support/fc';

const baseline = seedStage2Sim();
const run = (actions: SimAction[], rules: readonly SimRule[] = STAGE2_RULES) => replaySim(baseline, actions, rules);

describe('simStep', () => {
  it('uses the first matching rule, and the default reducer when none matches (Core Req 14.2)', () => {
    const first: SimRule = { id: 'first', applies: (_s, a) => a.t === 'power/on', run: (s) => ({ state: s, result: { ok: false, reason: 'first' } }) };
    const second: SimRule = { id: 'second', applies: () => true, run: (s) => ({ state: s, result: { ok: false, reason: 'second' } }) };
    expect(simStep(baseline, { t: 'power/on' }, [first, second])).toMatchObject({ rule: 'first', result: { ok: false, reason: 'first' } });
    expect(simStep(baseline, { t: 'power/off' }, [first])).toMatchObject({ rule: null, result: { ok: false } });
    expect(simStep(baseline, { t: 'power/on' }, [])).toMatchObject({ rule: null, result: { ok: true } });
  });

  it('a refused action leaves the same state reference', () => {
    const out = simStep(baseline, { t: 'task/delete', name: 'NoSuchTask' });
    expect(out.result.ok).toBe(false);
    expect(out.state).toBe(baseline);
  });

  it('power and boot: lanAtPowerOn records the cable, boot needs power', () => {
    expect(simStep(baseline, { t: 'boot', mode: 'safe' }).result.ok).toBe(false);
    const unplugged = run([{ t: 'net/set-lan', plugged: false }, { t: 'power/on' }]);
    expect(unplugged).toMatchObject({ power: 'on', bootMode: null, lanAtPowerOn: 'unplugged' });
    expect(run([{ t: 'power/on' }]).lanAtPowerOn).toBe('plugged');
    expect(run([{ t: 'power/on' }, { t: 'power/off' }])).toMatchObject({ power: 'off', bootMode: null, processes: [] });
  });

  it('Core Req 14.5: Safe Mode starts no autostart item, a normal boot starts them', () => {
    const safe = run([{ t: 'power/on' }, { t: 'boot', mode: 'safe' }]);
    expect(safe.bootMode).toBe('safe');
    expect(safe.processes.every((p) => p.source === null)).toBe(true);
    expect(safe.processes.some((p) => /wdog|apache_helper|msupd/i.test(p.name))).toBe(false);
    expect(safe.services.every((s) => !s.running)).toBe(true);

    const normal = run([{ t: 'power/on' }, { t: 'boot', mode: 'normal' }]);
    const names = normal.processes.map((p) => p.name);
    expect(names).toContain('wdog.exe');
    expect(names).toContain('apache_helper.exe');
    expect(names).toContain('httpd.exe');
    expect(normal.processes.filter((p) => p.source).every((p) => selectAutostarts(normal).some((a) => a.ref.kind === p.source!.kind))).toBe(true);
    // The payload and the stager are not autostart items: nothing starts them on boot.
    expect(names).not.toContain('msupd32.exe');
  });

  it('property: after any actions, a Safe Mode boot has no process started by an autostart item', () => {
    fc.assert(
      fc.property(fc.array(arbSimAction, { maxLength: 15 }), (actions) => {
        const s = replaySim(baseline, [...actions, { t: 'power/on' }, { t: 'power/off' }, { t: 'power/on' }, { t: 'boot', mode: 'safe' }], STAGE2_RULES);
        expect(s.bootMode).toBe('safe');
        expect(s.processes.every((p) => p.source === null)).toBe(true);
      }),
      fcOpts,
    );
  });

  it('services, tasks, registry, accounts and hosts: deletes remove exactly the named item', () => {
    const s = run([
      { t: 'task/delete', name: 'netinterfacecheck' },
      { t: 'service/delete', name: 'ApacheHelperSvc' },
      { t: 'reg/delete-value', key: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run', name: 'NetCheck' },
      { t: 'reg/delete-entry', key: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager', name: 'BootExecute', entry: 'autocheck apache_helper' },
      { t: 'account/delete', name: 'svc_sys' },
    ]);
    expect(s.tasks.map((t) => t.name)).not.toContain('NetInterfaceCheck');
    expect(s.tasks.map((t) => t.name)).toContain('DiskCacheCleanup');
    expect(s.services.map((x) => x.name)).not.toContain('ApacheHelperSvc');
    expect(s.services.map((x) => x.name)).toContain('NetIfMonSvc');
    const run1 = s.registry['HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run']!.map((v) => v.name);
    expect(run1).toEqual(['SeraAV']);
    const boot = s.registry['HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager']!.find((v) => v.name === 'BootExecute')!;
    expect(boot.data).toEqual(['autocheck autochk *']);
    expect(s.accounts.map((a) => a.name)).not.toContain('svc_sys');
    expect(simStep(s, { t: 'account/delete', name: 'Administrator' }).result).toMatchObject({ ok: false, code: 'protected-account' });
  });

  it('hosts parsing skips comments and keeps every name on a line', () => {
    expect(parseHosts('# c\r\n127.0.0.1\tlocalhost  alias # tail\r\n\r\n10.0.0.1 a.example\r\n')).toEqual([
      { ip: '127.0.0.1', host: 'localhost' },
      { ip: '127.0.0.1', host: 'alias' },
      { ip: '10.0.0.1', host: 'a.example' },
    ]);
  });

  it('binaries: protected attributes block delete until cleared; evidence-first blocks the dropper and payload', () => {
    const payload = 'C:/WINDOWS/Temp/msupd32.exe';
    const wdog = 'C:/WINDOWS/Temp/wdog.exe';
    expect(simStep(baseline, { t: 'binary/delete', path: wdog }, STAGE2_RULES).result).toMatchObject({ ok: false, code: 'protected-attrs', reason: 'Access is denied.' });
    expect(simStep(baseline, { t: 'binary/delete', path: payload }, STAGE2_RULES).result).toMatchObject({ ok: false, code: 'evidence-not-kept' });
    expect(simStep(baseline, { t: 'binary/delete', path: payload }, []).result.ok).toBe(true); // the rule is story, not OS

    const order = run([
      { t: 'sample/keep', path: payload },
      { t: 'sample/keep', path: 'C:/WINDOWS/Temp/upd_check.bat' },
      { t: 'binary/delete', path: payload },
      { t: 'binary/delete', path: 'C:/WINDOWS/Temp/upd_check.bat' },
      { t: 'binary/attrib', path: wdog, readonly: false, system: false, hidden: false },
      { t: 'binary/delete', path: wdog },
    ]);
    expect(order.binaries.filter((b) => !b.present).map((b) => b.id).sort()).toEqual(['file-payload-exe', 'file-stager-bat', 'file-wdog-exe']);
    expect(order.binaries.find((b) => b.id === 'file-apache-helper-exe')!.present).toBe(true);
  });

  it('network: backdoor ports are open with the firewall off; the rules and firewall actions close them', () => {
    const s = run([{ t: 'fw/set', on: true }, { t: 'fw/delete-rule', id: 'backdoor-1337' }, { t: 'fw/set-rule-enabled', id: 'backdoor-4444', enabled: false }]);
    expect(s.network.firewall.on).toBe(true);
    expect(s.network.rules.map((r) => r.id)).toEqual(['builtin-http', 'builtin-dns', 'backdoor-4444']);
    expect(simStep(baseline, { t: 'fw/delete-rule', id: 'builtin-http' }).result.ok).toBe(false);
    expect(simStep(baseline, { t: 'fw/delete-rule', id: 'nope' }).result.ok).toBe(false);
  });

  it('repair actions fix the damage; chkdsk and sfc destroy the Shadow Copies (game-plot.md 2.4)', () => {
    expect(baseline.shadowCopies).toHaveLength(1);
    const early = run([{ t: 'repair/chkdsk' }]);
    expect(early.damage.diskErrors).toBe(0);
    expect(early.shadowCopies).toEqual([]);
    const sfc = run([{ t: 'repair/sfc' }]);
    expect(sfc.damage.systemFiles).toEqual([]);
    expect(sfc.shadowCopies).toEqual([]);
    const boot = run([{ t: 'repair/bootrec' }, { t: 'repair/unlock-dir', path: 'c:/var/www/html' }]);
    expect(boot.damage).toMatchObject({ bootSector: false, lockedDirs: ['C:/srv/fileserver'] });
    expect(boot.shadowCopies).toHaveLength(1);
    // Repairing a healthy disk costs nothing.
    const healthy = run([{ t: 'repair/chkdsk' }]);
    expect(simStep(healthy, { t: 'repair/chkdsk' }, STAGE2_RULES).result.ok).toBe(true);
  });

  it('drives mount and unmount', () => {
    expect(run([{ t: 'drive/mount', letter: 'e' }]).drives.find((d) => d.letter === 'E')!.mounted).toBe(true);
    expect(simStep(baseline, { t: 'drive/mount', letter: 'Q' }).result.ok).toBe(false);
  });
});

describe('save and replay (Core Req 14.4)', () => {
  it('property: replaying the log reproduces the state exactly, and refused actions are never logged', () => {
    fc.assert(
      fc.property(fc.array(arbSimAction, { maxLength: 25 }), (actions) => {
        let state: GameState = { ...defaultGameState(), sim: baseline };
        for (const a of actions) {
          const out = applySim(state, a, STAGE2_RULES);
          if (!out.result.ok) expect(out.state).toBe(state);
          state = out.state;
        }
        expect(state.simLog.length).toBeLessThanOrEqual(actions.length);
        expect(replaySim(baseline, state.simLog, STAGE2_RULES)).toEqual(state.sim);
        // Through the save and back.
        const decoded = decodeSave(encodeSave(state, 0));
        expect(decoded.ok).toBe(true);
        if (!decoded.ok) return;
        expect(decoded.value.state.simLog).toEqual(state.simLog);
        const reloaded = hydrateSim({ ...defaultGameState(), simLog: decoded.value.state.simLog }, baseline, STAGE2_RULES);
        expect(reloaded.sim).toEqual(state.sim);
      }),
      fcOpts,
    );
  });

  it('the action log is capped (a full log refuses further changes)', () => {
    const full: GameState = { ...defaultGameState(), sim: baseline, simLog: Array.from({ length: MAX_SIM_LOG }, () => ({ t: 'power/on' }) as SimAction) };
    expect(applySim(full, { t: 'power/on' }, []).result).toMatchObject({ ok: false, code: 'log-full' });
  });
});

describe('action validation', () => {
  it('parseSimAction never throws and accepts only named actions with valid fields', () => {
    fc.assert(
      fc.property(fc.anything(), (x) => {
        const r = parseSimAction(x);
        if (r.ok) expect(parseSimAction(r.action).ok).toBe(true);
      }),
      fcOpts,
    );
    expect(parseSimAction({ t: 'boot', mode: 'recovery' }).ok).toBe(false);
    expect(parseSimAction({ t: 'drive/mount', letter: 'ee' }).ok).toBe(false);
    expect(parseSimAction({ t: 'drive/mount', letter: 'e' })).toEqual({ ok: true, action: { t: 'drive/mount', letter: 'E' } });
    expect(parseSimAction({ t: 'task/delete', name: 'a\0b' }).ok).toBe(false);
    expect(parseSimAction({ t: 'rm-rf' }).ok).toBe(false);
  });

  it('decodeSimLog drops invalid entries and keeps order', () => {
    expect(decodeSimLog([{ t: 'power/on' }, { t: 'nope' }, 3, { t: 'boot', mode: 'safe' }])).toEqual([{ t: 'power/on' }, { t: 'boot', mode: 'safe' }]);
    expect(decodeSimLog('x')).toEqual([]);
  });
});

describe('sim kernel (Core Req 14.3)', () => {
  it('emits sim:changed with the action type, and sim:denied with the reason', () => {
    const store = createStore<GameState>({ ...defaultGameState(), sim: baseline }, { freeze: true });
    const bus = createBus<SeraEvents>({ onError: () => {} });
    const changed: string[] = [];
    const denied: { type: string; reason: string; code?: string }[] = [];
    bus.on('sim:changed', (e) => changed.push(e.type));
    bus.on('sim:denied', (e) => denied.push(e));
    const kernel = createSimKernel({ store, bus, rules: STAGE2_RULES });

    expect(kernel.step({ t: 'power/on' }).ok).toBe(true);
    expect(kernel.step({ t: 'power/on' }).ok).toBe(false); // already on
    expect(kernel.step({ t: 'binary/delete', path: 'C:/WINDOWS/Temp/msupd32.exe' })).toMatchObject({ ok: false, code: 'evidence-not-kept' });
    expect(kernel.step({ t: 'fw/set', on: false }).ok).toBe(true); // already off: no change, no event
    expect(changed).toEqual(['power/on']);
    expect(denied.map((d) => d.type)).toEqual(['power/on', 'binary/delete']);
    expect(denied[1]).toMatchObject({ reason: 'Access is denied.', code: 'evidence-not-kept' });
    expect(store.getState().simLog).toEqual([{ t: 'power/on' }]);
  });
});
