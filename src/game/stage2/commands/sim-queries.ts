/**
 * Reads over the sim that the Terminal commands share. Pure functions of `SimState`, so a test can build a
 * state and check what a command would show.
 */
import type { SimProcess, SimState } from '../../../core/sim/model';
import { BACKDOOR_RULES, BINARIES, REGISTRY_ITEMS, ROGUE_ACCOUNT, SERVICES, TASKS } from '../story';
import { lower, same } from './types';

const nameOf = (volumePath: string) => volumePath.split('/').pop()!;
const dropped = (BINARIES as readonly { role: string; path: string }[]).filter((b) => b.role === 'dropped').map((b) => nameOf(b.path));
const payload = (BINARIES as readonly { role: string; path: string }[]).filter((b) => b.role === 'payload').map((b) => nameOf(b.path));

/** Image names of the processes the intruder runs. */
export const ROGUE_IMAGES: readonly string[] = [...dropped, ...payload];

export const isRogueProcess = (p: SimProcess) => ROGUE_IMAGES.some((n) => same(n, p.name));

/**
 * There is one web server process. `systemctl` calls its unit `apache2`; `tasklist` and the event log call the
 * image `httpd.exe`. Both names resolve to the same process (decision 31).
 */
export const WEB_UNIT = 'apache2';
export const WEB_IMAGE = 'httpd.exe';
export const WEB_SERVICE = 'Apache2';

/** The intruder's root-owned helper. While it runs it holds the web folder, and Stage 1 protects it from `kill`. */
export const HELPER_IMAGE = 'apache_helper.exe';

export function resolveProcessName(name: string): string {
  return same(name, WEB_UNIT) ? WEB_IMAGE : name;
}

/** The running process for a name or alias, or undefined. */
export function findProcess(sim: SimState, name: string): SimProcess | undefined {
  const image = resolveProcessName(name);
  return sim.processes.find((p) => same(p.name, image));
}

/** Everything the intruder left that starts on its own, or that still holds a door open. */
export function remainingPersistence(sim: SimState): string[] {
  const left: string[] = [];
  for (const t of TASKS as readonly { name: string }[]) if (sim.tasks.some((x) => same(x.name, t.name))) left.push(`task:${t.name}`);
  for (const s of SERVICES as readonly { name: string }[]) if (sim.services.some((x) => same(x.name, s.name))) left.push(`service:${s.name}`);
  const run = sim.registry[REGISTRY_ITEMS.run.key]?.some((v) => same(v.name, REGISTRY_ITEMS.run.name));
  const ifeo = sim.registry[REGISTRY_ITEMS.ifeo.key]?.some((v) => same(v.name, REGISTRY_ITEMS.ifeo.name));
  const boot = sim.registry[REGISTRY_ITEMS.bootExecute.key]?.some((v) => Array.isArray(v.data) && (v.data as readonly string[]).some((e) => same(e, REGISTRY_ITEMS.bootExecute.entry)));
  if (run) left.push('reg:run');
  if (ifeo) left.push('reg:ifeo');
  if (boot) left.push('reg:bootexecute');
  if (sim.accounts.some((a) => same(a.name, ROGUE_ACCOUNT.name))) left.push('account');
  for (const b of sim.binaries) if (b.present) left.push(`binary:${b.id}`);
  for (const r of BACKDOOR_RULES as readonly { id: string }[]) if (sim.network.rules.some((x) => x.id === r.id)) left.push(`rule:${r.id}`);
  return left;
}

/** The intruder is gone: nothing persists, no rogue process runs, no backdoor rule is left. */
export const isEradicated = (sim: SimState) => remainingPersistence(sim).length === 0 && !sim.processes.some(isRogueProcess);

export interface NetRow {
  readonly proto: 'TCP' | 'UDP';
  readonly local: string;
  readonly foreign: string;
  readonly state: string;
  readonly pid: number;
  /** True for a row nothing legitimate on this server explains. */
  readonly rogue: boolean;
}

const LAN_IP = (sim: SimState) => sim.network.adapter.ip;

/**
 * What `netstat` shows. Nothing listens until a normal boot has started the services. The intruder's
 * network monitor listens on its backdoor port and its helper holds an outbound connection while they run.
 */
export function netRows(sim: SimState): NetRow[] {
  if (sim.power !== 'on' || sim.bootMode !== 'normal') return [];
  const rows: NetRow[] = [];
  const pidOf = (name: string) => sim.processes.find((p) => same(p.name, name))?.pid ?? 4;
  for (const l of sim.network.listening) rows.push({ proto: 'TCP', local: `0.0.0.0:${l.port}`, foreign: '0.0.0.0:0', state: 'LISTENING', pid: pidOf(l.process), rogue: false });
  const wdog = sim.processes.find((p) => same(p.name, 'wdog.exe'));
  if (wdog) rows.push({ proto: 'TCP', local: '0.0.0.0:1337', foreign: '0.0.0.0:0', state: 'LISTENING', pid: wdog.pid, rogue: true });
  const helper = sim.processes.find((p) => same(p.name, 'apache_helper.exe'));
  if (helper && sim.network.link.plugged) rows.push({ proto: 'TCP', local: `${LAN_IP(sim)}:49812`, foreign: '10.10.162.57:4444', state: 'ESTABLISHED', pid: helper.pid, rogue: true });
  return rows;
}

/** The short names of services a process hosts: its own service, or those that share `svchost.exe`. */
export function servicesOf(sim: SimState, p: SimProcess): string[] {
  if (p.source?.kind === 'service') return [p.source.id];
  if (!same(p.name, 'svchost.exe')) return [];
  return sim.services.filter((s) => lower(s.binPath).endsWith('svchost.exe') && s.running).map((s) => s.name);
}
