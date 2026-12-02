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
    const boot = run([{ t: 'repair/bootrec' }, { t: 'repair/take-ownership', path: 'c:/var/www/html' }, { t: 'repair/unlock-dir', path: 'c:/var/www/html' }]);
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
    const actions: unknown[] = [];
    bus.on('sim:changed', (e) => (changed.push(e.type), actions.push(e.action)));
    bus.on('sim:denied', (e) => denied.push(e));
    const kernel = createSimKernel({ store, bus, rules: STAGE2_RULES });

    expect(kernel.step({ t: 'power/on' }).ok).toBe(true);
    expect(kernel.step({ t: 'power/on' }).ok).toBe(false); // already on
    expect(kernel.step({ t: 'binary/delete', path: 'C:/WINDOWS/Temp/msupd32.exe' })).toMatchObject({ ok: false, code: 'evidence-not-kept' });
    expect(kernel.step({ t: 'fw/set', on: false }).ok).toBe(true); // already off: no change, no event
    expect(changed).toEqual(['power/on']);
    expect(actions).toEqual([{ t: 'power/on' }]); // the payload carries the action itself
    expect(denied.map((d) => d.type)).toEqual(['power/on', 'binary/delete']);
    expect(denied[1]).toMatchObject({ reason: 'Access is denied.', code: 'evidence-not-kept' });
    expect(store.getState().simLog).toEqual([{ t: 'power/on' }]);
  });
});

describe('ownership and the database slice (increment 9)', () => {
  it('unlock-dir needs take-ownership first, and take-ownership needs a locked directory', () => {
    const dir = 'C:/var/www/html';
    expect(simStep(baseline, { t: 'repair/unlock-dir', path: dir }, STAGE2_RULES).result).toMatchObject({ ok: false, code: 'not-owner' });
    expect(simStep(baseline, { t: 'repair/take-ownership', path: 'C:/home' }, STAGE2_RULES).result.ok).toBe(false);
    const owned = run([{ t: 'repair/take-ownership', path: 'c:/var/www/html' }]);
    expect(owned.damage.ownedDirs).toEqual([dir]);
    expect(owned.damage.lockedDirs).toContain(dir); // owning does not unlock
    expect(run([{ t: 'repair/take-ownership', path: dir }, { t: 'repair/take-ownership', path: dir }]).damage.ownedDirs).toEqual([dir]);
    expect(run([{ t: 'repair/take-ownership', path: dir }, { t: 'repair/unlock-dir', path: dir }]).damage.lockedDirs).toEqual(['C:/srv/fileserver']);
  });

  it('the seed holds root, the site account, the rogue backup account, and the admin login', () => {
    expect(baseline.db.accounts.map((a) => `${a.user}@${a.host}`)).toEqual(['root@localhost', 'wpuser@localhost', 'backup@%']);
    expect(baseline.db.accounts.every((a) => !a.rotated)).toBe(true);
    expect(baseline.db.wpUsers).toEqual([{ login: 'admin', rotated: false }]);
    expect(baseline.db.imports).toEqual([]);
  });

  it('drop-user, set-password, wp-password and import change only the db slice', () => {
    const after = run([
      { t: 'db/drop-user', user: 'backup', host: '%' },
      { t: 'db/set-password', user: 'root', host: 'localhost' },
      { t: 'db/wp-password', login: 'admin' },
      { t: 'db/import', file: 'E:/Backups/db_clean.sql' },
      { t: 'db/import', file: 'E:/Backups/db_clean.sql' },
    ]);
    expect(after.db.accounts).toEqual([{ user: 'root', host: 'localhost', rotated: true }, { user: 'wpuser', host: 'localhost', rotated: false }]);
    expect(after.db.wpUsers).toEqual([{ login: 'admin', rotated: true }]);
    expect(after.db.imports).toEqual(['E:/Backups/db_clean.sql']);
    expect({ ...after, db: baseline.db }).toEqual({ ...baseline, db: baseline.db });
  });

  it('refuses unknown accounts and the root account', () => {
    expect(simStep(baseline, { t: 'db/drop-user', user: 'backup', host: 'localhost' }).result.ok).toBe(false);
    expect(simStep(baseline, { t: 'db/drop-user', user: 'root', host: 'localhost' }).result).toMatchObject({ ok: false, code: 'protected-account' });
    expect(simStep(baseline, { t: 'db/set-password', user: 'nobody', host: '%' }).result.ok).toBe(false);
    expect(simStep(baseline, { t: 'db/wp-password', login: 'ghost' }).result.ok).toBe(false);
  });

  it('the new actions validate their fields', () => {
    expect(parseSimAction({ t: 'db/drop-user', user: 'backup', host: '%' }).ok).toBe(true);
    for (const bad of [{ t: 'db/drop-user', user: '', host: '%' }, { t: 'db/drop-user', user: 'a' }, { t: 'db/wp-password' }, { t: 'db/import', file: 3 }, { t: 'repair/take-ownership' }]) {
      expect(parseSimAction(bad).ok).toBe(false);
    }
  });
});

describe('proc/spawn (a fork)', () => {
  const booted = run([{ t: 'net/set-lan', plugged: false }, { t: 'power/on' }, { t: 'boot', mode: 'normal' }]);
  const web = booted.processes.find((p) => p.name === 'httpd.exe')!;

  it('adds count copies of the parent with new, distinct pids', () => {
    const out = simStep(booted, { t: 'proc/spawn', pid: web.pid, count: 3 }, STAGE2_RULES);
    expect(out.result.ok).toBe(true);
    const added = out.state.processes.slice(booted.processes.length);
    expect(added).toHaveLength(3);
    expect(added.every((p) => p.name === 'httpd.exe' && p.user === web.user && p.parentPid === web.pid)).toBe(true);
    const pids = out.state.processes.map((p) => p.pid);
    expect(new Set(pids).size).toBe(pids.length);
  });

  it('a swarm saturates the machine: copies are busy, so CPU and memory reach their ceiling', () => {
    const s = simStep(booted, { t: 'proc/spawn', pid: web.pid, count: 50 }).state;
    const cpu = s.processes.reduce((n, p) => n + p.cpuPercent, 0);
    const mem = s.processes.reduce((n, p) => n + p.memKb, 0);
    expect(cpu).toBeGreaterThanOrEqual(100);
    expect(mem).toBeGreaterThan(256 * 1024);
    const copies = s.processes.slice(booted.processes.length);
    expect(copies.every((p) => p.cpuPercent >= 4 && p.memKb >= 8000)).toBe(true);
    expect(web.cpuPercent).toBeLessThan(4); // the parent itself is unchanged
    expect(s.processes.find((p) => p.pid === web.pid)).toEqual(web);
  });

  it('refuses a missing parent and a process table that would overflow', () => {
    expect(simStep(booted, { t: 'proc/spawn', pid: 99999, count: 1 }).result.ok).toBe(false);
    let s = booted;
    for (let i = 0; i < 4; i++) s = simStep(s, { t: 'proc/spawn', pid: web.pid, count: 50 }).state;
    expect(s.processes.length).toBeLessThanOrEqual(200);
    expect(simStep(s, { t: 'proc/spawn', pid: web.pid, count: 50 }).result).toMatchObject({ ok: false, code: 'process-limit' });
  });

  it('a reboot clears the copies; validation bounds the count', () => {
    const forked = simStep(booted, { t: 'proc/spawn', pid: web.pid, count: 5 }).state;
    const again = replaySim(forked, [{ t: 'power/off' }, { t: 'power/on' }, { t: 'boot', mode: 'normal' }]);
    expect(again.processes).toHaveLength(booted.processes.length);
    for (const count of [0, 51, 1.5, '3']) expect(parseSimAction({ t: 'proc/spawn', pid: 4, count }).ok).toBe(false);
    expect(parseSimAction({ t: 'proc/spawn', pid: 4, count: 50 }).ok).toBe(true);
  });
});

describe('service/start', () => {
  const normal = run([{ t: 'power/on' }, { t: 'boot', mode: 'normal' }]);

  it('stop then start brings the service and its process back, with a new pid', () => {
    const stopped = simStep(normal, { t: 'service/stop', name: 'Apache2' }).state;
    expect(stopped.processes.some((p) => p.name === 'httpd.exe')).toBe(false);
    const started = simStep(stopped, { t: 'service/start', name: 'apache2' });
    expect(started.result.ok).toBe(true);
    expect(started.state.services.find((s) => s.name === 'Apache2')!.running).toBe(true);
    const proc = started.state.processes.find((p) => p.name === 'httpd.exe')!;
    expect(proc.source).toEqual({ kind: 'service', id: 'Apache2' });
    expect(new Set(started.state.processes.map((p) => p.pid)).size).toBe(started.state.processes.length);
  });

  it('starting a running service changes nothing; an unknown or disabled one is refused', () => {
    expect(simStep(normal, { t: 'service/start', name: 'Apache2' }).state).toBe(normal);
    expect(simStep(normal, { t: 'service/start', name: 'Nope' }).result.ok).toBe(false);
    const disabled = { ...normal, services: normal.services.map((s) => (s.name === 'MySQL' ? { ...s, startType: 'disabled' as const, running: false } : s)) };
    expect(simStep(disabled, { t: 'service/start', name: 'MySQL' }).result).toMatchObject({ ok: false, code: 'service-disabled' });
  });

  it('stopping one service leaves the others, so the helper outlives the web server', () => {
    const stopped = simStep(normal, { t: 'service/stop', name: 'Apache2' }).state;
    expect(stopped.processes.some((p) => p.name === 'apache_helper.exe')).toBe(true);
  });
});

describe('damage/apply and power/off', () => {
  const damage = { t: 'damage/apply', systemFiles: ['C:/WINDOWS/system32/hal.dll'], diskErrors: 2, bootSector: true, lockedDirs: ['C:/var/www/html'] } as const;

  it('damage/apply replaces the damage list and drops ownership', () => {
    const owned = run([{ t: 'repair/take-ownership', path: 'C:/var/www/html' }]);
    const after = simStep(owned, damage).state;
    expect(after.damage).toEqual({ systemFiles: ['C:/WINDOWS/system32/hal.dll'], diskErrors: 2, bootSector: true, lockedDirs: ['C:/var/www/html'], ownedDirs: [] });
  });

  it('validates its lists and counts', () => {
    expect(parseSimAction(damage).ok).toBe(true);
    for (const bad of [{ ...damage, systemFiles: 'x' }, { ...damage, diskErrors: -1 }, { ...damage, bootSector: 1 }, { ...damage, lockedDirs: [''] }, { ...damage, systemFiles: Array(51).fill('C:/a') }]) {
      expect(parseSimAction(bad).ok).toBe(false);
    }
  });

  it('power/off stops every service and clears the LAN-at-power-on fact', () => {
    const on = run([{ t: 'power/on' }, { t: 'boot', mode: 'normal' }]);
    expect(on.services.some((s) => s.running)).toBe(true);
    const off = simStep(on, { t: 'power/off' }).state;
    expect(off.services.some((s) => s.running)).toBe(false);
    expect(off.lanAtPowerOn).toBeNull();
    expect(off.processes).toEqual([]);
  });
});
