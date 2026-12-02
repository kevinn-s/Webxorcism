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
const dirOf = (winPath: string) => winPath.slice(0, winPath.lastIndexOf('\\'));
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
  return {
    // The planted programs
    stagerName: stager.name,
    payloadName: payload.name,
    wdogName: wdog.name,
    wdogPath: wdog.winPath,
    helperName: helper.name,
    tempDir: dirOf(wdog.winPath),
    // Persistence
    task1: tasks[0]!.name,
    task2: tasks[1]!.name,
    task3: tasks[2]!.name,
    task2Minutes: String(tasks[1]!.everyMinutes),
    service1: services[0]!.name,
    service2: services[1]!.name,
    service2Display: services[1]!.displayName,
    runValue: REGISTRY_ITEMS.run.name,
    ifeoProgram: REGISTRY_ITEMS.ifeo.key.split('\\').pop()!,
    ifeoValue: REGISTRY_ITEMS.ifeo.name,
    bootEntry: REGISTRY_ITEMS.bootExecute.entry,
    account: ROGUE_ACCOUNT.name,
    loopback: POISONED_HOSTS.entries[0]!.ip,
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
    backupArchive: PHASE_NAMES.backupArchive,
    cleanDump: PHASE_NAMES.cleanDump,
    triageFolder: PHASE_NAMES.triageFolder,
    sampleExt: PHASE_NAMES.sampleExtension,
    vulnPlugin: PHASE_NAMES.vulnerablePlugin,
    wpConfig: PHASE_NAMES.wpConfig,
    rogueDbAccount: PHASE_NAMES.rogueDbAccount,
    localDiskLabel: PHASE_NAMES.localDiskLabel,
  };
}
