/**
 * The placeholder values for the Stage 2 text, taken from the story file and the evidence image, so a renamed
 * file, task or port changes the text with the data. Every placeholder used in a language file is listed here
 * (a test checks both directions).
 */
import { evidenceName } from '../salvage';
import {
  ATTACK_WINDOW,
  BACKDOOR_RULES,
  BINARIES,
  DAMAGE,
  HOSTS_PATH,
  PHASE_NAMES,
  POISONED_HOSTS,
  RECOVERED_DIR,
  REGISTRY_ITEMS,
  ROGUE_ACCOUNT,
  SERVICES,
  TASKS,
  formatIso
} from '../story';

type Named = { name: string };
type Binary = { role: string; name: string; winPath: string };

const binaries = BINARIES as readonly Binary[];
const binary = (name: string): Binary => {
  const b = binaries.find((x) => x.name === name);
  if (!b) throw new Error(`Story has no binary ${name}`);
  return b;
};
const toWin = (volumePath: string) => volumePath.replaceAll('/', '\\');

export function stage2Params(): Record<string, string> {
  const stager = binaries.find((b) => b.role === 'stager')!;
  const payload = binaries.find((b) => b.role === 'payload')!;
  const wdog = binary('wdog.exe');
  const helper = binary('apache_helper.exe');
  const tasks = TASKS as readonly (Named & { everyMinutes?: number })[];
  const services = SERVICES as readonly (Named & { displayName: string })[];
  const rules = BACKDOOR_RULES as readonly { port: number }[];
  const cutoff = formatIso(ATTACK_WINDOW.start).slice(11, 16);
  const backupDirWin = toWin(PHASE_NAMES.backupDir);
  return {
    // The planted programs
    stagerName: stager.name,
    stagerPath: stager.winPath,
    payloadName: payload.name,
    payloadPath: payload.winPath,
    wdogName: wdog.name,
    wdogPath: wdog.winPath,
    helperName: helper.name,
    helperPath: helper.winPath,
    triagePath: toWin(PHASE_NAMES.triageDir),
    // Persistence
    task1: tasks[0]!.name,
    task2: tasks[1]!.name,
    task3: tasks[2]!.name,
    task2Minutes: String(tasks[1]!.everyMinutes),
    service1: services[0]!.name,
    service2: services[1]!.name,
    runKey: REGISTRY_ITEMS.run.key,
    runValue: REGISTRY_ITEMS.run.name,
    ifeoKey: REGISTRY_ITEMS.ifeo.key,
    ifeoValue: REGISTRY_ITEMS.ifeo.name,
    sessionKey: REGISTRY_ITEMS.bootExecute.key,
    bootEntry: REGISTRY_ITEMS.bootExecute.entry,
    account: ROGUE_ACCOUNT.name,
    loopback: POISONED_HOSTS.entries[0]!.ip,
    hostsPathPosix: HOSTS_PATH.replace(/^C:/i, ''),
    port1: String(rules[0]!.port),
    port2: String(rules[1]!.port),
    cutoffClock: cutoff,
    // Files the player judges
    docName1: evidenceName('doc-q4'),
    docName2: evidenceName('doc-invoice-batch'),
    photoName1: evidenceName('pic-0733'),
    photoName2: evidenceName('pic-0784'),
    headerName: evidenceName('up-header'),
    avatarName: evidenceName('up-avatar'),
    mismatchName: evidenceName('pic-0735'),
    structuralName: evidenceName('doc-structural'),
    // Phase 3 and 4
    recoveredDir: toWin(RECOVERED_DIR),
    webRoot: toWin(PHASE_NAMES.webRoot),
    // The file server's folder, locked by the wiper with the web root (`DAMAGE.lockedDirs`).
    dataDir: toWin(DAMAGE.lockedDirs.find((d: string) => d !== PHASE_NAMES.webRoot)!),
    pluginPath: `${toWin(PHASE_NAMES.pluginsDir)}\\${PHASE_NAMES.vulnerablePlugin}`,
    backupArchive: PHASE_NAMES.backupArchive,
    backupArchivePath: `${backupDirWin}\\${PHASE_NAMES.backupArchive}`,
    backupLog: PHASE_NAMES.backupLog,
    cleanDump: PHASE_NAMES.cleanDump,
    cleanDumpPath: `${backupDirWin}\\${PHASE_NAMES.cleanDump}`,
    triageFolder: PHASE_NAMES.triageFolder,
    sampleExt: PHASE_NAMES.sampleExtension,
    vulnPlugin: PHASE_NAMES.vulnerablePlugin,
    wpConfig: PHASE_NAMES.wpConfig,
    dbName: PHASE_NAMES.dbName,
    dbSiteUser: PHASE_NAMES.dbSiteUser,
    wpAdminLogin: PHASE_NAMES.wpAdminLogin,
    rogueDbUser: PHASE_NAMES.rogueDbUser,
    rogueDbHost: PHASE_NAMES.rogueDbHost,
    localDiskLabel: PHASE_NAMES.localDiskLabel,
  };
}
