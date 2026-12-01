/**
 * The server as it was before the intruder, and the damage the wiper left (stage2 content.md "Story facts").
 * Everything here is legitimate. What the intruder added is in malware.js; the sim seed in
 * src/game/stage2/sim-seed.ts merges the two.
 */
import { COMPUTER, NETWORK } from './constants.js';
import { IFEO_KEY, POISONED_HOSTS, RUN_KEY, SESSION_MANAGER_KEY } from './malware.js';
import { at } from './time.js';

/** The processes of a clean Safe Mode session. Pids are fixed so the Terminal and Task Manager agree. */
export const BASE_PROCESSES = Object.freeze([
  { pid: 4, name: 'System', user: 'SYSTEM', parentPid: null, memKb: 220 },
  { pid: 8, name: 'smss.exe', user: 'SYSTEM', parentPid: 4, memKb: 420 },
  { pid: 12, name: 'csrss.exe', user: 'SYSTEM', parentPid: 8, memKb: 3480 },
  { pid: 16, name: 'winlogon.exe', user: 'SYSTEM', parentPid: 8, memKb: 4120 },
  { pid: 20, name: 'services.exe', user: 'SYSTEM', parentPid: 16, memKb: 3940 },
  { pid: 24, name: 'lsass.exe', user: 'SYSTEM', parentPid: 16, memKb: 7220 },
  { pid: 28, name: 'svchost.exe', user: 'SYSTEM', parentPid: 20, memKb: 5180 },
  { pid: 32, name: 'explorer.exe', user: 'op', parentPid: 16, memKb: 12560 }
].map(p => Object.freeze({ ...p, cpuPercent: 0, source: null })));

/** The web server runs only in a normal boot (Safe Mode starts no autostart). */
export const WEB_PROCESS = Object.freeze({ name: 'httpd.exe', user: 'SYSTEM', memKb: 21480, serviceName: 'Apache2' });

export const BASE_SERVICES = Object.freeze([
  { name: 'Apache2', displayName: 'Apache HTTP Server', binPath: 'C:\\Program Files\\Apache\\bin\\httpd.exe', startType: 'auto', account: 'LocalSystem' },
  { name: 'MySQL', displayName: 'MySQL Server', binPath: 'C:\\Program Files\\MySQL\\bin\\mysqld.exe', startType: 'auto', account: 'LocalSystem' },
  { name: 'EventLog', displayName: 'Event Log', binPath: 'C:\\WINDOWS\\system32\\services.exe', startType: 'auto', account: 'LocalSystem' },
  { name: 'Schedule', displayName: 'Task Scheduler', binPath: 'C:\\WINDOWS\\system32\\svchost.exe', startType: 'auto', account: 'LocalSystem' },
  { name: 'W32Time', displayName: 'Windows Time', binPath: 'C:\\WINDOWS\\system32\\svchost.exe', startType: 'auto', account: 'LocalService' },
  { name: 'SeraAV', displayName: 'SeraAV Realtime Protection', binPath: 'C:\\Program Files\\SeraAV\\seraav.exe', startType: 'auto', account: 'LocalSystem' },
  { name: 'SeraFW', displayName: 'SeraOS Firewall', binPath: 'C:\\WINDOWS\\system32\\serafw.exe', startType: 'auto', account: 'LocalSystem' },
  { name: 'LanmanServer', displayName: 'File Server', binPath: 'C:\\WINDOWS\\system32\\svchost.exe', startType: 'auto', account: 'LocalSystem' }
].map(s => Object.freeze({ ...s, installedAt: null })));

export const BASE_TASKS = Object.freeze([
  { name: 'BackupNightly', trigger: 'daily', at: '23:00', command: 'C:\\WINDOWS\\system32\\ntbackup.exe backup @C:\\Backup\\nightly.bks', runAs: 'SYSTEM', lastResult: 'failed' },
  { name: 'AVUpdate', trigger: 'daily', at: '06:00', command: 'C:\\Program Files\\SeraAV\\seraupd.exe /silent', runAs: 'SYSTEM', lastResult: 'ok' },
  { name: 'Defrag', trigger: 'weekly', at: 'Sun 03:00', command: 'C:\\WINDOWS\\system32\\defrag.exe C: -f', runAs: 'SYSTEM', lastResult: 'ok' }
].map(t => Object.freeze({ ...t, enabled: true, installedAt: null })));

/** Registry values that exist on a clean machine in the keys the intruder touched. */
export const BASE_REGISTRY = Object.freeze({
  [RUN_KEY]: Object.freeze([{ name: 'SeraAV', type: 'REG_SZ', data: 'C:\\Program Files\\SeraAV\\seraav.exe /tray' }]),
  [IFEO_KEY]: Object.freeze([]),
  [SESSION_MANAGER_KEY]: Object.freeze([{ name: 'BootExecute', type: 'REG_MULTI_SZ', data: Object.freeze(['autocheck autochk *']) }])
});

export const BASE_ACCOUNTS = Object.freeze([
  { name: 'Administrator', fullName: 'Built-in administrator', groups: ['Administrators'], disabled: false },
  { name: 'op', fullName: 'Incident responder', groups: ['Administrators'], disabled: false },
  { name: 'webadmin', fullName: 'Web administrator', groups: ['Administrators'], disabled: false },
  { name: 'jlim', fullName: 'J. Lim', groups: ['Users'], disabled: false },
  { name: 'mchen', fullName: 'M. Chen', groups: ['Users'], disabled: false },
  { name: 'pnguyen', fullName: 'P. Nguyen', groups: ['Users'], disabled: false },
  { name: 'helpdesk', fullName: 'Help desk', groups: ['Users'], disabled: false },
  { name: 'Guest', fullName: 'Guest', groups: ['Guests'], disabled: true }
].map(a => Object.freeze({ ...a, groups: Object.freeze([...a.groups]), createdAt: null })));

/** The `hosts` file before the intruder edited it. */
export const BASE_HOSTS_TEXT = ['# hosts file', `127.0.0.1\tlocalhost`, `${NETWORK.serverIp}\t${COMPUTER.toLowerCase()}`, ''].join('\r\n');

/** The `hosts` file as the intruder left it: the clean lines plus the antivirus update domains pointed at the machine. */
export function poisonedHostsText() {
  const added = POISONED_HOSTS.entries.map(e => `${e.ip}\t${e.host}`);
  return [...BASE_HOSTS_TEXT.split('\r\n').filter((line, i, all) => !(line === '' && i === all.length - 1)), ...added, ''].join('\r\n');
}

/** The one surviving Shadow Copy (the wipe was interrupted). It predates the breach. */
export const SHADOW_COPY = Object.freeze({ id: 'vss-0', drive: 'C:', createdAt: at('2003-11-21 01:00:00') });

/** Drives other than C:. The CD-R and the backup drive start unmounted. */
export const DRIVES = Object.freeze([
  { letter: 'C', label: 'Local Disk', kind: 'system', mounted: true, readOnly: false },
  { letter: 'D', label: 'DFIR Toolkit', kind: 'cdr', mounted: false, readOnly: true },
  { letter: 'E', label: 'External Backup', kind: 'backup', mounted: false, readOnly: false }
].map(d => Object.freeze(d)));

/** What the wiper broke, for `sfc`, `chkdsk` and `bootrec` to repair, and the folders that refuse the player. */
export const DAMAGE = Object.freeze({
  systemFiles: Object.freeze([
    'C:/WINDOWS/system32/ntoskrnl.exe',
    'C:/WINDOWS/system32/kernel32.dll',
    'C:/WINDOWS/system32/user32.dll',
    'C:/WINDOWS/system32/winlogon.exe',
    'C:/WINDOWS/system32/hal.dll',
    'C:/WINDOWS/system32/config/SYSTEM'
  ]),
  diskErrors: 3,
  bootSector: true,
  lockedDirs: Object.freeze(['C:/var/www/html', 'C:/srv/fileserver'])
});

/** The server's network before the intruder: adapter off (Stage 1 isolation), cable in, firewall stopped by the malware. */
export const BASE_NETWORK = Object.freeze({
  adapter: Object.freeze({ enabled: false, ip: NETWORK.serverIp, speedMbps: 100, connectedSince: null, packetsSent: 0, packetsReceived: 0 }),
  link: Object.freeze({ plugged: true }),
  firewall: Object.freeze({ on: false, blockAllExceptions: false, notifyOnBlock: true }),
  rules: Object.freeze([
    Object.freeze({ id: 'builtin-http', name: 'HTTP', port: 80, protocol: 'TCP', direction: 'Inbound', enabled: true, isBuiltIn: true, path: 'C:\\Program Files\\Apache\\bin\\httpd.exe', description: 'Allows web browsers on other computers to reach the web server on this computer.' }),
    Object.freeze({ id: 'builtin-dns', name: 'DNS Client', port: 53, protocol: 'UDP', direction: 'Outbound', enabled: true, isBuiltIn: true, path: '', description: 'Allows this computer to look up host names on the network.' })
  ]),
  /** For `netstat -ano`: what listens and what is connected, after a normal boot. */
  listening: Object.freeze([
    { port: 80, process: 'httpd.exe' },
    { port: 3306, process: 'mysqld.exe' },
    { port: 445, process: 'System' }
  ].map(l => Object.freeze(l)))
});
