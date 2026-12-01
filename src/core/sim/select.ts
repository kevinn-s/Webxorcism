/**
 * Derived reads over the sim (Core Req 14.7): the only way apps and predicates look at it beyond the plain
 * slice selectors in `core/selectors.ts`.
 */
import type { AutostartRef, SimEventRecord, SimFirewallRule, SimNetwork, SimState } from './model';

export const selectProcesses = (s: SimState) => s.processes;

export interface AutostartItem {
  readonly ref: AutostartRef;
  /** The command or program the item starts. */
  readonly target: string;
}

/** Everything that starts something on its own: services, startup and logon tasks, Run values, Boot Execute entries, IFEO debuggers. */
export function selectAutostarts(s: SimState): AutostartItem[] {
  const out: AutostartItem[] = [];
  for (const svc of s.services) if (svc.startType === 'auto') out.push({ ref: { kind: 'service', id: svc.name }, target: svc.binPath });
  for (const t of s.tasks) if (t.enabled) out.push({ ref: { kind: 'task', id: t.name }, target: t.command });
  for (const [key, values] of Object.entries(s.registry)) {
    const autostartKey = /\\Run$/i.test(key) || /Image File Execution Options\\/i.test(key) || /\\Session Manager$/i.test(key);
    if (!autostartKey) continue;
    for (const v of values) {
      if (Array.isArray(v.data)) for (const entry of v.data as readonly string[]) out.push({ ref: { kind: 'registry', id: `${key}\\${v.name}#${entry}` }, target: entry });
      else out.push({ ref: { kind: 'registry', id: `${key}\\${v.name}` }, target: String(v.data) });
    }
  }
  return out;
}

export function selectEvents(s: SimState, filter: { channel?: SimEventRecord['channel']; eventId?: number } = {}): readonly SimEventRecord[] {
  return s.eventLogs.filter((e) => (!filter.channel || e.channel === filter.channel) && (filter.eventId === undefined || e.eventId === filter.eventId));
}

export const isRuleEffective = (fw: SimNetwork['firewall'], rule: SimFirewallRule) => fw.on && !fw.blockAllExceptions && rule.enabled;

/**
 * Whether traffic on a port could pass, assuming the adapter is connected. With the firewall off everything
 * passes; with it on only an effective rule for the same port, protocol and direction opens it.
 * This is the same decision as `isTrafficAllowed` in the Network & Firewall panel (a test keeps them equal),
 * minus the link and adapter state, so a goal such as "port 1337 is closed" is not met just because the cable is out.
 */
export function portOpenWhenConnected(net: SimNetwork, port: { port: number; protocol: 'TCP' | 'UDP'; direction: 'Inbound' | 'Outbound' }): boolean {
  if (!net.firewall.on) return true;
  return net.rules.some((r) => isRuleEffective(net.firewall, r) && r.port === port.port && r.protocol === port.protocol && r.direction === port.direction);
}

export const selectAccountsInGroup = (s: SimState, group: string) =>
  s.accounts.filter((a) => a.groups.some((g) => g.toLowerCase() === group.toLowerCase()));

/** Malware binaries that are still on disk. */
export const selectPresentBinaries = (s: SimState) => s.binaries.filter((b) => b.present);
