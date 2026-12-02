/**
 * Bark triggers: structure only (stage2 Req 5). A bark names the action and the records it reacts to, the
 * outcome it speaks for, and the key of its line. The words are in `text/en.json`.
 *
 * Lookup (the planner, increment 6): the entry matching (action, record, detail, outcome), else the generic line
 * for (action, outcome). `detail` narrows an entry: for `tag` it is the tag chosen, for `sim` a variant.
 * `outcome` is `right` when the player's action is part of the answer, otherwise `wrong`.
 */
import { DISCOVERY } from './discoveries';
import { OVERWRITTEN_PHOTOS, TRAP_DOCUMENTS } from './salvage';
import { BACKDOOR_RULES, PHASE_NAMES, POISONED_HOSTS, REGISTRY_ITEMS, ROGUE_ACCOUNT, SERVICES, TASKS } from './story';
import { NEUTRAL_VARIANTS, textKey, type BarkAction, type BarkOutcome } from './text/keys';

export interface BarkDef {
  readonly action: BarkAction;
  /** Event ids (`pin`), file ids (`tag`, `stage-clean`), discovery ids (`discover`), sim action types (`sim`), deny codes (`denied`). */
  readonly records: readonly string[];
  readonly detail?: readonly string[];
  readonly outcome: BarkOutcome;
  readonly key: string;
}

const entry = (action: BarkAction, group: string, outcome: BarkOutcome, records: readonly string[], detail?: readonly string[]): BarkDef => ({
  action,
  records,
  outcome,
  key: textKey.bark(action, group, outcome),
  ...(detail ? { detail } : {}),
});
/** A group with a line for each outcome: `right` for the records, `wrong` when the same records are misplaced. */
const both = (action: BarkAction, group: string, records: readonly string[], rightDetail?: readonly string[], wrongDetail?: readonly string[]): BarkDef[] => [
  entry(action, group, 'right', records, rightDetail),
  entry(action, group, 'wrong', records, wrongDetail),
];

const SET_ASIDE = ['evidence', 'quarantine'];
const RESTORE = ['restore'];
const named = <T extends { discovery: string }>(list: readonly T[], index: number) => (list as T[])[index]!.discovery;

/** Pinning events on the timeline (s2-timeline). One group per kind of record. */
const pins: BarkDef[] = [
  ...both('pin', 'initial-access', ['ev-sec-528-attacker']),
  ...both('pin', 'execution', ['ev-sec-592-payload']),
  ...both('pin', 'persistence', ['ev-sys-7045-apachehelper', 'ev-sys-7045-netifmon']),
  ...both('pin', 'account-creation', ['ev-sec-624-svcsys', 'ev-sec-636-svcsys', 'ev-sec-592-net-user', 'ev-sec-592-net-localgroup']),
  ...both('pin', 'defense-protection', ['ev-sys-7036-av-stopped', 'ev-sys-7036-fw-stopped']),
  ...both('pin', 'defense-shadow', ['ev-sec-592-vssadmin']),
  ...both('pin', 'shutdown', ['ev-sys-6008-unexpected']),
];

/** Tagging files in the Forensic Viewer (s2-origin, s2-salvage, s2-eradicate). */
const tags: BarkDef[] = [
  ...both('tag', 'stager', ['file-stager-bat'], SET_ASIDE, RESTORE),
  ...both('tag', 'payload', ['file-payload-exe'], SET_ASIDE, RESTORE),
  ...both('tag', 'dropped', ['file-wdog-exe', 'file-apache-helper-exe'], SET_ASIDE, RESTORE),
  ...both('tag', 'disguised-image', ['up-header'], SET_ASIDE, RESTORE),
  ...both('tag', 'webshell', ['up-avatar'], SET_ASIDE, RESTORE),
  ...both('tag', 'disguised-photo', ['pic-0735'], SET_ASIDE, RESTORE),
  ...both('tag', 'disguised-document', ['doc-structural'], SET_ASIDE, RESTORE),
  // The macro documents are traps: Restore is the expected tag in Phase 2.4, so its line is `right` and reads as
  // ordinary. Quarantine is the expected tag in Phase 3, and each document has its own uneasy line.
  entry('tag', 'trap-restore', 'right', TRAP_DOCUMENTS, RESTORE),
  entry('tag', 'trap-q4', 'right', ['doc-q4'], ['quarantine']),
  entry('tag', 'trap-invoice', 'right', ['doc-invoice-batch'], ['quarantine']),
];

const stageClean: BarkDef[] = [entry('stage-clean', 'photos', 'right', OVERWRITTEN_PHOTOS)];

/** Terminal and panel discoveries (s2-persistence, and the Phase 3 and 4 checks). Only real findings get a scripted line. */
const discoveries: BarkDef[] = [
  entry('discover', 'task-netinterface', 'right', [named(TASKS, 0)]),
  entry('discover', 'task-diskcache', 'right', [named(TASKS, 1)]),
  entry('discover', 'task-timesync', 'right', [named(TASKS, 2)]),
  entry('discover', 'service-apachehelper', 'right', [named(SERVICES, 0)]),
  entry('discover', 'service-netifmon', 'right', [named(SERVICES, 1)]),
  entry('discover', 'reg-run', 'right', [REGISTRY_ITEMS.run.discovery]),
  entry('discover', 'reg-ifeo', 'right', [REGISTRY_ITEMS.ifeo.discovery]),
  entry('discover', 'reg-bootexecute', 'right', [REGISTRY_ITEMS.bootExecute.discovery]),
  entry('discover', 'account', 'right', [ROGUE_ACCOUNT.discovery]),
  entry('discover', 'hosts', 'right', [POISONED_HOSTS.discovery]),
  entry('discover', 'ports', 'right', (BACKDOOR_RULES as readonly { discovery: string }[]).map((r) => r.discovery)),
  entry('discover', 'backup-hash', 'right', [DISCOVERY.backupHashVerified]),
];

/** Sim changes that get a line (Phase 1) and refusals the player should hear about. */
const sim: BarkDef[] = [
  entry('sim', 'lan-unplugged', 'right', ['net/set-lan'], ['unplugged']),
  entry('sim', 'db-account-dropped', 'right', ['db/drop-user'], [`${PHASE_NAMES.rogueDbUser}@${PHASE_NAMES.rogueDbHost}`]),
  entry('sim', 'power-on', 'wrong', ['power/on']),
  entry('denied', 'evidence-not-kept', 'wrong', ['evidence-not-kept']),
  entry('denied', 'protected-attrs', 'wrong', ['protected-attrs']),
];

export const BARKS: readonly BarkDef[] = [...pins, ...tags, ...stageClean, ...discoveries, ...sim];

/** The fallback for an action when a record has no scripted line (stage2 Req 5.5). */
export interface GenericBark {
  readonly action: BarkAction;
  readonly outcome: BarkOutcome;
  readonly key: string;
}
const generic = (action: BarkAction, outcome: BarkOutcome): GenericBark => ({ action, outcome, key: textKey.genericBark(action, outcome) });

export const GENERIC_BARKS: readonly GenericBark[] = [
  generic('pin', 'right'),
  generic('pin', 'wrong'),
  generic('tag', 'right'),
  generic('tag', 'wrong'),
  generic('flag', 'right'),
  generic('flag', 'wrong'),
  generic('discover', 'right'),
  generic('discover', 'wrong'),
  generic('stage-clean', 'right'),
  generic('stage-clean', 'wrong'),
  generic('denied', 'wrong'),
];

/** Lines the planner rotates through for repeated wrong actions, so the same line never repeats back to back. */
export const NEUTRAL_BARK_KEYS: readonly string[] = Array.from({ length: NEUTRAL_VARIANTS }, (_, i) => textKey.neutralBark(i + 1));

/** Every text key the barks use. */
export function barkTextKeys(): string[] {
  return [...BARKS.map((b) => b.key), ...GENERIC_BARKS.map((g) => g.key), ...NEUTRAL_BARK_KEYS];
}
