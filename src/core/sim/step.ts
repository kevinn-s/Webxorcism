/**
 * `simStep` (Core Req 14.1 to 14.3, 14.5): the only way the sim changes.
 *
 * - The first `SimRule` whose `applies` is true handles the action; with no match the default reducer runs.
 * - Rules are story behaviour supplied by the game layer. The default reducer is generic OS behaviour.
 * - A refused action returns the same state reference and `{ ok: false, reason, code? }`.
 * - Safe Mode starts no autostart item: `boot` with mode `safe` builds a process list without any process
 *   whose `source` is a service, task or registry item (Core Req 14.5).
 */
import { decodeSimLog, type SimAction } from './actions';
import type {
  AutostartRef,
  SimAccount,
  SimBinary,
  SimHostsEntry,
  SimNetwork,
  SimProcess,
  SimRegistryValue,
  SimState,
} from './model';

/** The most processes the sim holds. A fork stops at this. */
export const MAX_PROCESSES = 200;
/** A forked copy is busy: it uses at least this much CPU and memory, so a swarm saturates the machine. */
export const FORK_MIN_CPU = 4;
export const FORK_MIN_MEM_KB = 8000;

export type SimResult = { ok: true } | { ok: false; reason: string; code?: string };

export interface SimRule {
  readonly id: string;
  applies(s: SimState, a: SimAction): boolean;
  run(s: SimState, a: SimAction): { state: SimState; result: SimResult };
}

export interface StepOutput {
  readonly state: SimState;
  readonly result: SimResult;
  /** The id of the rule that handled the action, or null for the default reducer. */
  readonly rule: string | null;
}

export const refuse = (s: SimState, reason: string, code?: string): { state: SimState; result: SimResult } => ({
  state: s,
  result: code ? { ok: false, reason, code } : { ok: false, reason },
});
const done = (state: SimState): { state: SimState; result: SimResult } => ({ state, result: { ok: true } });

export function simStep(s: SimState, a: SimAction, rules: readonly SimRule[] = []): StepOutput {
  for (const rule of rules) {
    if (rule.applies(s, a)) {
      const out = rule.run(s, a);
      return { ...out, rule: rule.id };
    }
  }
  return { ...defaultReduce(s, a), rule: null };
}

// ---------------------------------------------------------------------------------------------------------
// Helpers

const lower = (x: string) => x.toLowerCase();
const same = (a: string, b: string) => lower(a) === lower(b);

/**
 * The program of a command line. A path may contain spaces ("C:\Program Files\...\httpd.exe /tray"), so take
 * everything up to the first executable extension, and fall back to the first word.
 */
export function exeName(cmd: string): string {
  const text = cmd.trim().replace(/^"/, '');
  const m = /^(.+?\.(?:exe|bat|cmd|com))(?:["\s]|$)/i.exec(text);
  const program = m ? m[1]! : text.split(/\s+/)[0]!;
  return program.split('\\').pop()!;
}

/** Services, tasks and registry values that start something on a normal boot, as autostart processes. */
export function autostartProcesses(s: SimState): SimProcess[] {
  const out: Omit<SimProcess, 'pid'>[] = [];
  for (const svc of s.services) {
    if (svc.startType !== 'auto') continue;
    out.push({ name: exeName(svc.binPath), user: svc.account === 'LocalSystem' ? 'SYSTEM' : svc.account, parentPid: 20, cpuPercent: 0, memKb: 1800, source: { kind: 'service', id: svc.name } });
  }
  for (const task of s.tasks) {
    if (!task.enabled || (task.trigger !== 'startup' && task.trigger !== 'logon')) continue;
    out.push({ name: exeName(task.command), user: task.runAs, parentPid: 20, cpuPercent: 0, memKb: 1500, source: { kind: 'task', id: task.name } });
  }
  for (const [key, values] of Object.entries(s.registry)) {
    if (!/\\Run$/i.test(key)) continue;
    for (const v of values) {
      if (typeof v.data !== 'string') continue;
      out.push({ name: exeName(v.data), user: 'op', parentPid: 32, cpuPercent: 0, memKb: 1500, source: { kind: 'registry', id: `${key}\\${v.name}` } });
    }
  }
  const firstPid = 100;
  // One process per executable per source, numbered after the base processes, in a stable order.
  return out.map((p, i) => ({ ...p, pid: firstPid + i * 4 }));
}

/** The process list after a boot. Base processes always; autostart processes only in a normal boot. */
export function bootProcesses(s: SimState, mode: 'normal' | 'safe', base: readonly SimProcess[]): SimProcess[] {
  const baseOnly = base.filter((p) => p.source === null);
  return mode === 'safe' ? baseOnly : [...baseOnly, ...autostartProcesses(s)];
}

/** Parse the text of a `hosts` file into entries. Comments and blank lines are skipped. */
export function parseHosts(text: string): SimHostsEntry[] {
  const out: SimHostsEntry[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const [ip, ...names] = line.split(/\s+/);
    if (!ip) continue;
    for (const host of names) out.push({ ip, host });
  }
  return out;
}

function updateAt<T>(list: readonly T[], index: number, next: T): T[] {
  return list.map((x, i) => (i === index ? next : x));
}

// ---------------------------------------------------------------------------------------------------------
// The default reducer

export function defaultReduce(s: SimState, a: SimAction): { state: SimState; result: SimResult } {
  switch (a.t) {
    case 'power/on':
      if (s.power === 'on') return refuse(s, 'The machine is already on.');
      return done({ ...s, power: 'on', bootMode: null, lanAtPowerOn: s.network.link.plugged ? 'plugged' : 'unplugged', processes: [] });
    case 'power/off':
      if (s.power === 'off') return refuse(s, 'The machine is already off.');
      // Powering off stops every service and ends the power cycle: nothing booted, so no boot-time LAN fact either.
      return done({ ...s, power: 'off', bootMode: null, lanAtPowerOn: null, processes: [], services: s.services.map((svc) => (svc.running ? { ...svc, running: false } : svc)) });
    case 'boot': {
      if (s.power !== 'on') return refuse(s, 'The machine is off.');
      // Safe Mode runs no autostart item; a normal boot starts every automatic service (Core Req 14.5).
      const services = s.services.map((svc) => ({ ...svc, running: a.mode === 'normal' && svc.startType === 'auto' }));
      const withServices = { ...s, services };
      return done({ ...withServices, bootMode: a.mode, processes: bootProcesses(withServices, a.mode, s.baseProcesses) });
    }

    // ---- network (the `network` slice; same rules as the Network & Firewall panel's store)
    case 'net/set-lan':
      return s.network.link.plugged === a.plugged ? done(s) : done({ ...s, network: { ...s.network, link: { plugged: a.plugged } } });
    case 'net/set-adapter':
      return s.network.adapter.enabled === a.enabled ? done(s) : done({ ...s, network: { ...s.network, adapter: { ...s.network.adapter, enabled: a.enabled, connectedSince: null } } });
    case 'fw/set': {
      const fw = { ...s.network.firewall };
      if (a.on !== undefined) fw.on = a.on;
      if (a.blockAllExceptions !== undefined) fw.blockAllExceptions = a.blockAllExceptions;
      const unchanged = fw.on === s.network.firewall.on && fw.blockAllExceptions === s.network.firewall.blockAllExceptions;
      return unchanged ? done(s) : done({ ...s, network: { ...s.network, firewall: fw } });
    }
    case 'fw/set-rule-enabled': {
      const i = s.network.rules.findIndex((r) => r.id === a.id);
      if (i < 0) return refuse(s, 'No such firewall rule.');
      const rule = s.network.rules[i]!;
      if (rule.enabled === a.enabled) return done(s);
      return done({ ...s, network: { ...s.network, rules: updateAt(s.network.rules, i, { ...rule, enabled: a.enabled }) } });
    }
    case 'fw/delete-rule': {
      const rule = s.network.rules.find((r) => r.id === a.id);
      if (!rule) return refuse(s, 'No such firewall rule.');
      if (rule.isBuiltIn) return refuse(s, 'A built-in rule cannot be deleted.');
      return done({ ...s, network: { ...s.network, rules: s.network.rules.filter((r) => r.id !== a.id) } });
    }

    // ---- processes, services, tasks
    case 'proc/end': {
      const p = s.processes.find((x) => x.pid === a.pid);
      if (!p) return refuse(s, `The process "${a.pid}" not found.`);
      if (p.user === 'SYSTEM') return refuse(s, 'Access is denied.', 'access-denied');
      return done({ ...s, processes: s.processes.filter((x) => x.pid !== a.pid) });
    }
    case 'proc/spawn': {
      // A fork: `count` copies of one process, each with a new pid. The machine holds at most MAX_PROCESSES.
      const parent = s.processes.find((x) => x.pid === a.pid);
      if (!parent) return refuse(s, `The process "${a.pid}" not found.`);
      if (s.processes.length + a.count > MAX_PROCESSES) return refuse(s, 'The system cannot create another process.', 'process-limit');
      let pid = s.processes.reduce((m, p) => Math.max(m, p.pid), 0);
      const copies: SimProcess[] = Array.from({ length: a.count }, () => ({ ...parent, pid: (pid += 4), parentPid: parent.pid, cpuPercent: Math.max(parent.cpuPercent, FORK_MIN_CPU), memKb: Math.max(parent.memKb, FORK_MIN_MEM_KB) }));
      return done({ ...s, processes: [...s.processes, ...copies] });
    }
    case 'service/start': {
      const i = s.services.findIndex((x) => same(x.name, a.name));
      if (i < 0) return refuse(s, 'The specified service does not exist as an installed service.');
      const svc = s.services[i]!;
      if (svc.startType === 'disabled') return refuse(s, 'The service cannot be started, either because it is disabled or because it has no enabled devices associated with it.', 'service-disabled');
      if (svc.running) return done(s);
      const pid = s.processes.reduce((m, p) => Math.max(m, p.pid), 0) + 4;
      const proc: SimProcess = { pid, name: exeName(svc.binPath), user: svc.account === 'LocalSystem' ? 'SYSTEM' : svc.account, parentPid: 20, cpuPercent: 0, memKb: 1800, source: { kind: 'service', id: svc.name } };
      return done({ ...s, services: updateAt(s.services, i, { ...svc, running: true }), processes: [...s.processes, proc] });
    }
    case 'service/stop': {
      const i = s.services.findIndex((x) => same(x.name, a.name));
      if (i < 0) return refuse(s, `The specified service does not exist as an installed service.`);
      const svc = s.services[i]!;
      if (!svc.running) return done(s);
      return done({ ...s, services: updateAt(s.services, i, { ...svc, running: false }), processes: s.processes.filter((p) => !(p.source?.kind === 'service' && same(p.source.id, svc.name))) });
    }
    case 'service/delete': {
      const svc = s.services.find((x) => same(x.name, a.name));
      if (!svc) return refuse(s, `The specified service does not exist as an installed service.`);
      return done({ ...s, services: s.services.filter((x) => x !== svc), processes: s.processes.filter((p) => !(p.source?.kind === 'service' && same(p.source.id, svc.name))) });
    }
    case 'task/delete': {
      const task = s.tasks.find((x) => same(x.name, a.name));
      if (!task) return refuse(s, 'The system cannot find the file specified.');
      return done({ ...s, tasks: s.tasks.filter((x) => x !== task), processes: s.processes.filter((p) => !(p.source?.kind === 'task' && same(p.source.id, task.name))) });
    }

    // ---- registry
    case 'reg/delete-value': {
      const key = Object.keys(s.registry).find((k) => same(k, a.key));
      const values = key ? s.registry[key]! : undefined;
      const value = values?.find((v) => same(v.name, a.name));
      if (!key || !values || !value) return refuse(s, 'The system was unable to find the specified registry key or value.');
      return done({ ...s, registry: { ...s.registry, [key]: values.filter((v) => v !== value) } });
    }
    case 'reg/delete-entry': {
      const key = Object.keys(s.registry).find((k) => same(k, a.key));
      const values = key ? s.registry[key]! : undefined;
      const idx = values ? values.findIndex((v) => same(v.name, a.name)) : -1;
      const value: SimRegistryValue | undefined = values?.[idx];
      if (!key || !values || !value || !Array.isArray(value.data)) return refuse(s, 'The system was unable to find the specified registry key or value.');
      const entries = (value.data as readonly string[]).filter((e) => !same(e, a.entry));
      if (entries.length === value.data.length) return refuse(s, 'The system was unable to find the specified registry entry.');
      return done({ ...s, registry: { ...s.registry, [key]: updateAt(values, idx, { ...value, data: entries }) } });
    }

    // ---- accounts and hosts
    case 'account/delete': {
      const acc = s.accounts.find((x) => same(x.name, a.name));
      if (!acc) return refuse(s, 'The user name could not be found.');
      if (same(acc.name, 'Administrator') || same(acc.name, 'op')) return refuse(s, 'The user account cannot be deleted.', 'protected-account');
      return done({ ...s, accounts: s.accounts.filter((x) => x !== acc) as SimAccount[] });
    }
    case 'hosts/set-from-text':
      return done({ ...s, hosts: parseHosts(a.text) });

    // ---- drives
    case 'drive/mount':
    case 'drive/unmount': {
      const i = s.drives.findIndex((d) => same(d.letter, a.letter));
      if (i < 0) return refuse(s, 'The system cannot find the drive specified.');
      const mounted = a.t === 'drive/mount';
      const drive = s.drives[i]!;
      return drive.mounted === mounted ? done(s) : done({ ...s, drives: updateAt(s.drives, i, { ...drive, mounted }) });
    }

    // ---- malware binaries
    case 'binary/attrib': {
      const i = s.binaries.findIndex((b) => b.present && same(b.path, a.path));
      if (i < 0) return refuse(s, 'File not found.');
      const bin = s.binaries[i]!;
      const attrs = {
        readonly: a.readonly ?? bin.attrs.readonly,
        system: a.system ?? bin.attrs.system,
        hidden: a.hidden ?? bin.attrs.hidden,
      };
      if (attrs.readonly === bin.attrs.readonly && attrs.system === bin.attrs.system && attrs.hidden === bin.attrs.hidden) return done(s);
      return done({ ...s, binaries: updateAt(s.binaries, i, { ...bin, attrs }) });
    }
    case 'binary/delete': {
      const i = s.binaries.findIndex((b) => b.present && same(b.path, a.path));
      if (i < 0) return refuse(s, 'The system cannot find the file specified.');
      const bin: SimBinary = s.binaries[i]!;
      if (bin.attrs.readonly || bin.attrs.system) return refuse(s, 'Access is denied.', 'protected-attrs');
      return done({ ...s, binaries: updateAt(s.binaries, i, { ...bin, present: false }) });
    }
    case 'sample/keep': {
      const i = s.binaries.findIndex((b) => same(b.path, a.path));
      if (i < 0) return refuse(s, 'File not found.');
      const bin = s.binaries[i]!;
      return bin.sampleKept ? done(s) : done({ ...s, binaries: updateAt(s.binaries, i, { ...bin, sampleKept: true }) });
    }

    // ---- repair
    case 'repair/take-ownership': {
      const dir = s.damage.lockedDirs.find((d) => same(d, a.path));
      if (!dir) return refuse(s, 'The directory is not locked.');
      if (s.damage.ownedDirs.some((d) => same(d, dir))) return done(s);
      return done({ ...s, damage: { ...s.damage, ownedDirs: [...s.damage.ownedDirs, dir] } });
    }
    case 'repair/unlock-dir': {
      const dir = s.damage.lockedDirs.find((d) => same(d, a.path));
      if (!dir) return refuse(s, 'The directory is not locked.');
      if (!s.damage.ownedDirs.some((d) => same(d, dir))) return refuse(s, 'Access is denied.', 'not-owner');
      return done({ ...s, damage: { ...s.damage, lockedDirs: s.damage.lockedDirs.filter((d) => d !== dir) } });
    }
    case 'repair/sfc':
      return s.damage.systemFiles.length ? done({ ...s, damage: { ...s.damage, systemFiles: [] } }) : done(s);
    case 'repair/chkdsk':
      return s.damage.diskErrors ? done({ ...s, damage: { ...s.damage, diskErrors: 0 } }) : done(s);
    case 'repair/bootrec':
      return s.damage.bootSector ? done({ ...s, damage: { ...s.damage, bootSector: false } }) : done(s);

    case 'damage/apply':
      // What the wiper leaves behind. Replaces the damage list; ownership of a directory does not survive it.
      return done({ ...s, damage: { systemFiles: [...a.systemFiles], diskErrors: a.diskErrors, bootSector: a.bootSector, lockedDirs: [...a.lockedDirs], ownedDirs: [] } });

    // ---- database
    case 'db/drop-user': {
      const acc = s.db.accounts.find((x) => x.user === a.user && x.host === a.host);
      if (!acc) return refuse(s, `Operation DROP USER failed for '${a.user}'@'${a.host}'`, 'no-such-user');
      if (acc.user === 'root') return refuse(s, "Access denied; you cannot drop the root account.", 'protected-account');
      return done({ ...s, db: { ...s.db, accounts: s.db.accounts.filter((x) => x !== acc) } });
    }
    case 'db/set-password': {
      const i = s.db.accounts.findIndex((x) => x.user === a.user && x.host === a.host);
      if (i < 0) return refuse(s, `Operation ALTER USER failed for '${a.user}'@'${a.host}'`, 'no-such-user');
      const acc = s.db.accounts[i]!;
      return acc.rotated ? done(s) : done({ ...s, db: { ...s.db, accounts: updateAt(s.db.accounts, i, { ...acc, rotated: true }) } });
    }
    case 'db/wp-password': {
      const i = s.db.wpUsers.findIndex((x) => x.login === a.login);
      if (i < 0) return refuse(s, 'No such WordPress user.', 'no-such-user');
      const u = s.db.wpUsers[i]!;
      return u.rotated ? done(s) : done({ ...s, db: { ...s.db, wpUsers: updateAt(s.db.wpUsers, i, { ...u, rotated: true }) } });
    }
    case 'db/import':
      return s.db.imports.includes(a.file) ? done(s) : done({ ...s, db: { ...s.db, imports: [...s.db.imports, a.file] } });
  }
}

// ---------------------------------------------------------------------------------------------------------
// Replay (save and checkpoints)

/** Apply a list of actions in order. Refused actions are skipped, so replaying a valid log is exact. */
export function replaySim(baseline: SimState, actions: readonly SimAction[], rules: readonly SimRule[] = []): SimState {
  let state = baseline;
  for (const action of actions) {
    const out = simStep(state, action, rules);
    if (out.result.ok) state = out.state;
  }
  return state;
}

export { decodeSimLog };
export type { AutostartRef, SimNetwork };

