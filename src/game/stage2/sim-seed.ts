/**
 * The Stage 2 sim at the end of Stage 1: the baseline machine plus everything the intruder planted, generated
 * from the story file and a seed (Core Req 14.6, stage2 Req 13.3). The machine is off, as the player left it.
 */
import type { SimAccount, SimBinary, SimRegistry, SimService, SimState, SimTask } from '../../core/sim/model';
import { parseHosts } from '../../core/sim/step';
import {
  BACKDOOR_RULES,
  BASE_ACCOUNTS,
  BASE_HOSTS_TEXT,
  BASE_NETWORK,
  BASE_PROCESSES,
  BASE_REGISTRY,
  BASE_SERVICES,
  BASE_TASKS,
  BINARIES,
  DAMAGE,
  DEFAULT_SEED,
  DRIVES,
  PHASE_NAMES,
  POISONED_HOSTS,
  REGISTRY_ITEMS,
  ROGUE_ACCOUNT,
  SERVICES,
  SHADOW_COPY,
  TASKS,
  buildEventLog,
} from '../../../apps/story/index.js';

export function seedStage2Sim(seed: number = DEFAULT_SEED): SimState {
  const services: SimService[] = [
    ...BASE_SERVICES.map((s) => ({ ...s, startType: s.startType as SimService['startType'], running: false })),
    ...SERVICES.map((s) => ({
      name: s.name,
      displayName: s.displayName,
      binPath: s.binPath,
      startType: s.startType as SimService['startType'],
      account: s.account,
      running: false,
      installedAt: s.installedAt,
    })),
  ];

  const tasks: SimTask[] = [
    ...BASE_TASKS.map((t) => ({ ...t, trigger: t.trigger as SimTask['trigger'], lastResult: t.lastResult as SimTask['lastResult'] })),
    ...TASKS.map((t) => ({
      name: t.name,
      trigger: t.trigger as SimTask['trigger'],
      ...('everyMinutes' in t ? { everyMinutes: t.everyMinutes as number } : {}),
      command: t.command,
      runAs: t.runAs,
      enabled: true,
      installedAt: t.installedAt,
    })),
  ];

  const registry: Record<string, SimRegistry[string]> = {};
  for (const [key, values] of Object.entries(BASE_REGISTRY)) registry[key] = values.map((v) => ({ ...v, type: v.type as 'REG_SZ' | 'REG_MULTI_SZ', data: Array.isArray(v.data) ? [...v.data] : (v.data as string) }));
  const { run, ifeo, bootExecute } = REGISTRY_ITEMS;
  registry[run.key] = [...(registry[run.key] ?? []), { name: run.name, type: 'REG_SZ', data: run.data, installedAt: run.installedAt }];
  registry[ifeo.key] = [...(registry[ifeo.key] ?? []), { name: ifeo.name, type: 'REG_SZ', data: ifeo.data, installedAt: ifeo.installedAt }];
  registry[bootExecute.key] = (registry[bootExecute.key] ?? []).map((v) =>
    v.name === bootExecute.name && Array.isArray(v.data) ? { ...v, data: [...(v.data as readonly string[]), bootExecute.entry], installedAt: bootExecute.installedAt } : v,
  );

  const accounts: SimAccount[] = [
    ...BASE_ACCOUNTS.map((a) => ({ ...a })),
    { name: ROGUE_ACCOUNT.name, fullName: ROGUE_ACCOUNT.fullName, groups: [...ROGUE_ACCOUNT.groups], disabled: false, createdAt: ROGUE_ACCOUNT.createdAt },
  ];

  const binaries: SimBinary[] = BINARIES.map((b) => ({
    id: b.id,
    path: b.path,
    role: b.role,
    present: true,
    attrs: { ...b.attrs },
    sampleKept: false,
  }));

  return {
    power: 'off',
    bootMode: null,
    lanAtPowerOn: null,
    processes: [],
    baseProcesses: BASE_PROCESSES.map((p) => ({ ...p })),
    services,
    tasks,
    registry,
    accounts,
    hosts: [...parseHosts(BASE_HOSTS_TEXT), ...POISONED_HOSTS.entries.map((e) => ({ ip: e.ip, host: e.host }))],
    eventLogs: buildEventLog({ seed }).map((e) => ({ ...e })),
    network: {
      adapter: { ...BASE_NETWORK.adapter },
      link: { ...BASE_NETWORK.link },
      firewall: { ...BASE_NETWORK.firewall },
      rules: [
        ...BASE_NETWORK.rules.map((r) => ({ ...r, protocol: r.protocol as 'TCP' | 'UDP', direction: r.direction as 'Inbound' | 'Outbound' })),
        ...BACKDOOR_RULES.map(({ installedAt: _installedAt, discovery: _discovery, ...rule }) => ({
          ...rule,
          protocol: rule.protocol as 'TCP' | 'UDP',
          direction: rule.direction as 'Inbound' | 'Outbound',
        })),
      ],
      listening: BASE_NETWORK.listening.map((l) => ({ ...l })),
    },
    binaries,
    drives: DRIVES.map((d) => ({ ...d, kind: d.kind as 'system' | 'backup' | 'cdr' })),
    shadowCopies: [{ ...SHADOW_COPY }],
    damage: {
      systemFiles: [...DAMAGE.systemFiles],
      diskErrors: DAMAGE.diskErrors,
      bootSector: DAMAGE.bootSector,
      lockedDirs: [...DAMAGE.lockedDirs],
      ownedDirs: [],
    },
    db: {
      // Server accounts as the intruder left them: the site account, root, and the rogue backup user (any host).
      accounts: [
        { user: 'root', host: 'localhost', rotated: false },
        { user: PHASE_NAMES.dbSiteUser, host: 'localhost', rotated: false },
        { user: PHASE_NAMES.rogueDbUser, host: PHASE_NAMES.rogueDbHost, rotated: false },
      ],
      wpUsers: [{ login: PHASE_NAMES.wpAdminLogin, rotated: false }],
      imports: [],
    },
  };
}
