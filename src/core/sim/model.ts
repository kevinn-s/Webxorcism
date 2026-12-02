/**
 * The simulated system model (Core design "Shared contract: simulated system model", Core Req 14).
 * Pure data, DOM-free. The Stage 2 slices are listed in webxorcism-stage2 requirements 13.1.
 *
 * What is saved: the story seed regenerates the logs, drives and catalog, so a save holds only the log of
 * applied actions (`GameState.simLog`). `replaySim(baseline, log)` rebuilds the state exactly.
 */
export type BootMode = 'normal' | 'safe';
export type PowerState = 'on' | 'off';
export type AutostartKind = 'service' | 'task' | 'registry';
export interface AutostartRef {
  readonly kind: AutostartKind;
  readonly id: string;
}

export interface SimProcess {
  readonly pid: number;
  readonly name: string;
  readonly user: string;
  readonly parentPid: number | null;
  readonly cpuPercent: number;
  readonly memKb: number;
  /** The autostart item that started it, or null for a base process. Safe Mode starts none of these. */
  readonly source: AutostartRef | null;
}

export interface SimService {
  readonly name: string;
  readonly displayName: string;
  readonly binPath: string;
  readonly startType: 'auto' | 'manual' | 'disabled';
  readonly account: string;
  readonly running: boolean;
  readonly installedAt: number | null;
}

export type TaskTrigger = 'startup' | 'logon' | 'timer' | 'daily' | 'weekly';
export interface SimTask {
  readonly name: string;
  readonly trigger: TaskTrigger;
  readonly everyMinutes?: number;
  readonly at?: string;
  readonly command: string;
  readonly runAs: string;
  readonly enabled: boolean;
  readonly installedAt: number | null;
  readonly lastResult?: 'ok' | 'failed';
}

export interface SimRegistryValue {
  readonly name: string;
  readonly type: 'REG_SZ' | 'REG_MULTI_SZ' | 'REG_DWORD';
  /** REG_MULTI_SZ holds its entries as a list. */
  readonly data: string | readonly string[];
  readonly installedAt?: number;
}
export type SimRegistry = Readonly<Record<string, readonly SimRegistryValue[]>>;

export interface SimAccount {
  readonly name: string;
  readonly fullName: string;
  readonly groups: readonly string[];
  readonly disabled: boolean;
  readonly createdAt: number | null;
}

export interface SimHostsEntry {
  readonly ip: string;
  readonly host: string;
}

/** The Event Viewer's `EventRecord` (apps/event-viewer/core/event-model.js), as plain data. */
export interface SimEventRecord {
  readonly id: string;
  readonly channel: 'Application' | 'Security' | 'System';
  readonly level: string;
  readonly eventId: number;
  readonly time: number;
  readonly source: string;
  readonly user: string;
  readonly category?: string;
  readonly computer?: string;
  readonly description: string;
  readonly data?: Readonly<Record<string, string>>;
}

export type Protocol = 'TCP' | 'UDP';
export type Direction = 'Inbound' | 'Outbound';
export interface SimFirewallRule {
  readonly id: string;
  readonly name: string;
  readonly port: number;
  readonly protocol: Protocol;
  readonly direction: Direction;
  readonly enabled: boolean;
  readonly isBuiltIn: boolean;
  readonly path: string;
  readonly description: string;
}

/** The `network` slice. Same shape as the Network & Firewall panel's `NetState`, plus what `netstat` needs. */
export interface SimNetwork {
  readonly adapter: {
    readonly enabled: boolean;
    readonly ip: string;
    readonly speedMbps: number;
    readonly connectedSince: number | null;
    readonly packetsSent: number;
    readonly packetsReceived: number;
  };
  readonly link: { readonly plugged: boolean };
  readonly firewall: { readonly on: boolean; readonly blockAllExceptions: boolean; readonly notifyOnBlock: boolean };
  readonly rules: readonly SimFirewallRule[];
  readonly listening: readonly { readonly port: number; readonly process: string }[];
}

export type BinaryRole = 'stager' | 'payload' | 'dropped';
export interface SimBinary {
  readonly id: string;
  /** Upstream volume form, for example `C:/WINDOWS/Temp/wdog.exe`. */
  readonly path: string;
  readonly role: BinaryRole;
  readonly present: boolean;
  readonly attrs: { readonly readonly: boolean; readonly system: boolean; readonly hidden: boolean };
  /** A defanged copy exists in Triage (set by `sample/keep`). */
  readonly sampleKept: boolean;
}

export interface SimDrive {
  readonly letter: string;
  readonly label: string;
  readonly kind: 'system' | 'backup' | 'cdr';
  readonly mounted: boolean;
  readonly readOnly: boolean;
}

export interface SimShadowCopy {
  readonly id: string;
  readonly drive: string;
  readonly createdAt: number;
}

export interface SimDamage {
  readonly systemFiles: readonly string[];
  readonly diskErrors: number;
  readonly bootSector: boolean;
  readonly lockedDirs: readonly string[];
  /** Locked directories the operator has taken ownership of (`takeown`). Unlocking needs this first. */
  readonly ownedDirs: readonly string[];
}

/** A MySQL account. `rotated` is true once its password was changed after the intrusion. */
export interface SimDbAccount {
  readonly user: string;
  readonly host: string;
  readonly rotated: boolean;
}

/** The database slice: server accounts, WordPress admin logins, and the dumps imported so far. */
export interface SimDb {
  readonly accounts: readonly SimDbAccount[];
  readonly wpUsers: readonly { readonly login: string; readonly rotated: boolean }[];
  /** Volume paths of the SQL files imported with `source`, in order. */
  readonly imports: readonly string[];
}

export interface SimState {
  readonly power: PowerState;
  /** null while the machine is off or has not finished booting (the hang). */
  readonly bootMode: BootMode | null;
  /** Whether the LAN cable was plugged when the machine was last powered on. */
  readonly lanAtPowerOn: 'plugged' | 'unplugged' | null;
  readonly processes: readonly SimProcess[];
  /** The processes every boot starts (system processes). A boot adds autostart processes in a normal boot only. */
  readonly baseProcesses: readonly SimProcess[];
  readonly services: readonly SimService[];
  readonly tasks: readonly SimTask[];
  readonly registry: SimRegistry;
  readonly accounts: readonly SimAccount[];
  readonly hosts: readonly SimHostsEntry[];
  readonly eventLogs: readonly SimEventRecord[];
  readonly network: SimNetwork;
  readonly binaries: readonly SimBinary[];
  readonly drives: readonly SimDrive[];
  readonly shadowCopies: readonly SimShadowCopy[];
  readonly damage: SimDamage;
  readonly db: SimDb;
}

/** A neutral sim for tests and for states created before the story seed is applied. */
export function emptySim(): SimState {
  return {
    power: 'off',
    bootMode: null,
    lanAtPowerOn: null,
    processes: [],
    baseProcesses: [],
    services: [],
    tasks: [],
    registry: {},
    accounts: [],
    hosts: [],
    eventLogs: [],
    network: {
      adapter: { enabled: true, ip: '0.0.0.0', speedMbps: 100, connectedSince: null, packetsSent: 0, packetsReceived: 0 },
      link: { plugged: true },
      firewall: { on: true, blockAllExceptions: false, notifyOnBlock: true },
      rules: [],
      listening: [],
    },
    binaries: [],
    drives: [],
    shadowCopies: [],
    damage: { systemFiles: [], diskErrors: 0, bootSector: false, lockedDirs: [], ownedDirs: [] },
    db: { accounts: [], wpUsers: [], imports: [] },
  };
}
