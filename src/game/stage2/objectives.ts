/**
 * The Stage 2 objectives: structure only. Ids, completion predicates, dependencies, the selectors an item
 * watches, and the keys of its text. No player-facing string is written here; the words are in
 * `text/en.json` and are found by key (see `text/keys.ts`).
 *
 * A predicate reads state only through `read(selectorName)` (stage2 Req 2.2). Opening a window, scrolling or
 * having a row on screen never makes one true (Req 2.1): each needs a recorded judgement, discovery or sim fact.
 */
import type { CustodyRecord, Tag } from '../../core/game-state';
import type { ItemDef, ItemKind, ObjectiveDef, Read } from '../../core/objectives/types';
import { portOpenWhenConnected } from '../../core/sim/select';
import { DISCOVERY } from './discoveries';
import { OVERWRITTEN_PHOTOS, PLANTED, REQUIRED, TRAP_DOCUMENTS, originalPath, posixOfVolume, recoveredPath } from './salvage';
import {
  BACKDOOR_RULES,
  BINARIES,
  IFEO_KEY,
  PHASE_NAMES,
  POISONED_HOSTS,
  RECOVERED_DIR,
  REGISTRY_ITEMS,
  ROGUE_ACCOUNT,
  RUN_KEY,
  SERVICES,
  SESSION_MANAGER_KEY,
  TASKS,
  TIMELINE_EXPECTED,
} from './story';
import { itemText, objectiveText } from './text/keys';

type SelectorName = Parameters<Read>[0];

// ---------------------------------------------------------------------------------------------------------
// Small readers over selector results

const lower = (s: string) => s.toLowerCase();
const tagIs = (read: Read, id: string, ...tags: Tag[]) => tags.includes(read('tags')[id] as Tag);
const hasCustody = (read: Read, id: string, action: CustodyRecord['action']) => read('custody').some((r) => r.fileId === id && r.action === action);
const discovered = (read: Read, id: string) => read('discoveries')[id] !== undefined;
const allDiscovered = (read: Read, ids: readonly string[]) => ids.every((id) => discovered(read, id));
const inspected = (read: Read, fileId: string, tab: 'hex' | 'text') => read('inspected')[`${fileId}:${tab}`] === true;
const existsAt = (read: Read, path: string) => read('watch')[path]?.exists === true;
const goneAt = (read: Read, path: string) => read('watch')[path]?.exists === false;
const binaryOf = (read: Read, id: string) => read('binaries').find((b) => b.id === id);
const registryValues = (read: Read, key: string) => {
  const registry = read('registry');
  const k = Object.keys(registry).find((x) => lower(x) === lower(key));
  return k ? registry[k]! : [];
};

// ---------------------------------------------------------------------------------------------------------
// Story-driven sets

const bins = BINARIES as readonly { id: string; role: string }[];
const STAGER = bins.find((b) => b.role === 'stager')!.id;
const PAYLOAD = bins.find((b) => b.role === 'payload')!.id;
const DROPPED = bins.filter((b) => b.role === 'dropped').map((b) => b.id);
const plantedSet = new Set(PLANTED);
const trapSet = new Set(TRAP_DOCUMENTS);
const backdoors = BACKDOOR_RULES as readonly { port: number; protocol: 'TCP' | 'UDP'; direction: 'Inbound' | 'Outbound'; discovery: string }[];
const taskDiscoveries = (TASKS as readonly { discovery: string }[]).map((t) => t.discovery);
const serviceDiscoveries = (SERVICES as readonly { discovery: string }[]).map((s) => s.discovery);
const regDiscoveries = [REGISTRY_ITEMS.run.discovery, REGISTRY_ITEMS.ifeo.discovery, REGISTRY_ITEMS.bootExecute.discovery];
const taskNames = (TASKS as readonly { name: string }[]).map((t) => t.name);
const serviceNames = (SERVICES as readonly { name: string }[]).map((s) => s.name);
const poisonedHosts = new Set(POISONED_HOSTS.entries.map((e: { host: string }) => lower(e.host)));

const slotIds = Object.keys(TIMELINE_EXPECTED) as (keyof typeof TIMELINE_EXPECTED)[];

const RECOVERED_FILES = [...new Set(REQUIRED.map((id) => recoveredPath(id, RECOVERED_DIR)))];
const MANIFEST = `${posixOfVolume(RECOVERED_DIR)}/manifest.txt`;
const ORIGINAL_FILES = [...new Set(REQUIRED.map(originalPath))];
const INFECTED_FILES = ['up-avatar', 'up-header'].map(originalPath);
const WP_CONFIG_FILE = `${posixOfVolume(PHASE_NAMES.webRoot)}/${PHASE_NAMES.wpConfig}`;
const PLUGIN_DIR = `${posixOfVolume(PHASE_NAMES.pluginsDir)}/${PHASE_NAMES.vulnerablePlugin}`;

// ---------------------------------------------------------------------------------------------------------
// Items

interface ItemSpec {
  kind: ItemKind;
  watches: readonly SelectorName[];
  done: (read: Read) => boolean;
  dependsOn?: readonly string[];
  watchPaths?: readonly string[];
}
const item = (id: string, spec: ItemSpec): ItemDef => ({
  id,
  kind: spec.kind,
  watches: spec.watches,
  done: spec.done,
  text: itemText(id),
  ...(spec.dependsOn ? { dependsOn: spec.dependsOn } : {}),
  ...(spec.watchPaths ? { watchPaths: spec.watchPaths } : {}),
});

/** Evidence tagged and logged: the tag, a custody record, and optionally a content tab that was opened. */
const setAside = (read: Read, id: string, tab?: 'hex' | 'text') =>
  tagIs(read, id, 'evidence') && hasCustody(read, id, 'Evidence') && (tab === undefined || inspected(read, id, tab));

const phase1: ObjectiveDef[] = [
  {
    id: 's2-isolate',
    checkpoint: 's2-isolate',
    text: objectiveText('s2-isolate'),
    items: [item('iso-1', { kind: 'single', watches: ['lanAtPowerOn'], done: (read) => read('lanAtPowerOn') === 'unplugged' })],
  },
  {
    id: 's2-safe-mode',
    checkpoint: 's2-safe-mode',
    text: objectiveText('s2-safe-mode'),
    items: [item('safe-1', { kind: 'single', watches: ['bootMode', 'power'], done: (read) => read('power') === 'on' && read('bootMode') === 'safe' })],
  },
];

const phase2: ObjectiveDef[] = [
  {
    id: 's2-timeline',
    checkpoint: 's2-timeline',
    text: objectiveText('s2-timeline'),
    items: [
      item('tl-1', {
        kind: 'set',
        watches: ['pins'],
        // Done when every slot holds an accepted record. A wrong record in a slot keeps that slot, and the item, unfinished.
        done: (read) => {
          const pins = read('pins');
          return slotIds.every((slot) => (TIMELINE_EXPECTED[slot] as readonly string[]).includes(pins[slot] ?? ''));
        },
      }),
    ],
  },
  {
    id: 's2-origin',
    checkpoint: 's2-origin',
    text: objectiveText('s2-origin'),
    items: [
      item('or-1', { kind: 'single', watches: ['tags', 'inspected', 'custody'], done: (read) => setAside(read, STAGER, 'text') }),
      item('or-2', { kind: 'single', watches: ['tags', 'inspected', 'custody'], dependsOn: ['or-1'], done: (read) => setAside(read, PAYLOAD, 'hex') }),
    ],
  },
  {
    id: 's2-persistence',
    checkpoint: 's2-persistence',
    text: objectiveText('s2-persistence'),
    items: [
      item('pe-1', { kind: 'discovery', watches: ['discoveries'], done: (read) => discovered(read, DISCOVERY.processesChecked) }),
      item('pe-2', { kind: 'set', watches: ['discoveries'], done: (read) => allDiscovered(read, taskDiscoveries) }),
      item('pe-3', { kind: 'set', watches: ['discoveries'], done: (read) => allDiscovered(read, serviceDiscoveries) }),
      item('pe-4', { kind: 'set', watches: ['discoveries'], done: (read) => allDiscovered(read, regDiscoveries) }),
      item('pe-5', { kind: 'discovery', watches: ['discoveries'], done: (read) => discovered(read, ROGUE_ACCOUNT.discovery) }),
      item('pe-6', { kind: 'discovery', watches: ['discoveries'], done: (read) => discovered(read, POISONED_HOSTS.discovery) }),
      item('pe-7', { kind: 'set', watches: ['discoveries'], done: (read) => allDiscovered(read, backdoors.map((b) => b.discovery)) }),
    ],
  },
  {
    id: 's2-salvage',
    checkpoint: 's2-salvage',
    text: objectiveText('s2-salvage'),
    items: [
      item('sa-1', { kind: 'single', watches: ['discoveries'], done: (read) => discovered(read, DISCOVERY.diskSourceAdded) }),
      item('sa-2', {
        kind: 'set',
        watches: ['tags'],
        dependsOn: ['sa-1'],
        // Every needed file is tagged Restore, and no planted file is.
        done: (read) => REQUIRED.every((id) => tagIs(read, id, 'restore')) && PLANTED.every((id) => !tagIs(read, id, 'restore')),
      }),
      item('sa-3', {
        kind: 'set',
        watches: ['tags', 'custody'],
        dependsOn: ['sa-1'],
        // Every planted file is set aside with a custody record, and no legitimate file is quarantined.
        done: (read) =>
          PLANTED.every((id) => tagIs(read, id, 'evidence', 'quarantine') && read('custody').some((r) => r.fileId === id)) &&
          Object.entries(read('tags')).every(([id, tag]) => tag !== 'quarantine' || plantedSet.has(id) || trapSet.has(id)),
      }),
      item('sa-4', { kind: 'set', watches: ['stagedClean'], dependsOn: ['sa-1'], done: (read) => OVERWRITTEN_PHOTOS.every((id) => read('stagedClean')[id] === true) }),
    ],
  },
];

const phase3: ObjectiveDef[] = [
  {
    id: 's2-eradicate',
    checkpoint: 's2-eradicate',
    text: objectiveText('s2-eradicate'),
    items: [
      item('er-1', { kind: 'set', watches: ['binaries'], done: (read) => [STAGER, PAYLOAD].every((id) => binaryOf(read, id)?.sampleKept === true) }),
      item('er-2', { kind: 'set', watches: ['binaries'], dependsOn: ['er-1'], done: (read) => [STAGER, PAYLOAD].every((id) => binaryOf(read, id)?.present === false) }),
      item('er-3', { kind: 'set', watches: ['binaries'], dependsOn: ['er-2'], done: (read) => DROPPED.every((id) => binaryOf(read, id)?.present === false) }),
      item('er-4', { kind: 'set', watches: ['tasks'], done: (read) => !read('tasks').some((t) => taskNames.some((n) => lower(n) === lower(t.name))) }),
      item('er-5', { kind: 'set', watches: ['services'], done: (read) => !read('services').some((s) => serviceNames.some((n) => lower(n) === lower(s.name))) }),
      item('er-6', {
        kind: 'set',
        watches: ['registry'],
        done: (read) =>
          !registryValues(read, RUN_KEY).some((v) => lower(v.name) === lower(REGISTRY_ITEMS.run.name)) &&
          !registryValues(read, IFEO_KEY).some((v) => lower(v.name) === lower(REGISTRY_ITEMS.ifeo.name)) &&
          !registryValues(read, SESSION_MANAGER_KEY).some(
            (v) => lower(v.name) === lower(REGISTRY_ITEMS.bootExecute.name) && Array.isArray(v.data) && (v.data as readonly string[]).some((e) => lower(e) === lower(REGISTRY_ITEMS.bootExecute.entry)),
          ),
      }),
      item('er-7', { kind: 'single', watches: ['accounts'], done: (read) => !read('accounts').some((a) => lower(a.name) === lower(ROGUE_ACCOUNT.name)) }),
      item('er-8', {
        kind: 'single',
        watches: ['hosts'],
        done: (read) => !read('hosts').some((h) => h.ip === '127.0.0.1' && poisonedHosts.has(lower(h.host))),
      }),
      item('er-9', {
        kind: 'single',
        watches: ['network'],
        // "Closed" is judged as if the adapter were connected, so an unplugged cable does not count as a fix.
        done: (read) => {
          const net = read('network');
          return net.firewall.on && backdoors.every((b) => !portOpenWhenConnected(net, { port: b.port, protocol: b.protocol, direction: b.direction }));
        },
      }),
      item('er-10', {
        kind: 'set',
        watches: ['tags', 'custody', 'stagedClean'],
        done: (read) => TRAP_DOCUMENTS.every((id) => tagIs(read, id, 'quarantine') && hasCustody(read, id, 'Quarantine') && read('stagedClean')[id] === true),
      }),
    ],
  },
  {
    id: 's2-restore',
    checkpoint: 's2-restore',
    text: objectiveText('s2-restore'),
    items: [
      item('re-1', { kind: 'single', watches: ['discoveries'], done: (read) => discovered(read, DISCOVERY.backupHashVerified) }),
      item('re-2', {
        kind: 'set',
        watches: ['watch'],
        watchPaths: [MANIFEST, ...RECOVERED_FILES],
        done: (read) => existsAt(read, MANIFEST) && RECOVERED_FILES.every((p) => existsAt(read, p)),
      }),
      item('re-3', { kind: 'single', watches: ['damage'], done: (read) => read('damage').lockedDirs.length === 0 }),
      item('re-4', {
        kind: 'set',
        watches: ['damage'],
        dependsOn: ['re-3'],
        done: (read) => {
          const d = read('damage');
          return d.systemFiles.length === 0 && d.diskErrors === 0 && !d.bootSector;
        },
      }),
      item('re-5', { kind: 'set', watches: ['watch'], watchPaths: INFECTED_FILES, dependsOn: ['re-2', 're-4'], done: (read) => INFECTED_FILES.every((p) => goneAt(read, p)) }),
      item('re-6', { kind: 'single', watches: ['watch'], watchPaths: [WP_CONFIG_FILE], dependsOn: ['re-5', 're-1'], done: (read) => existsAt(read, WP_CONFIG_FILE) }),
      item('re-7', { kind: 'single', watches: ['watch'], watchPaths: [PLUGIN_DIR], dependsOn: ['re-6'], done: (read) => goneAt(read, PLUGIN_DIR) }),
    ],
  },
];

const phase4and5: ObjectiveDef[] = [
  {
    id: 's2-recover',
    checkpoint: 's2-recover',
    text: objectiveText('s2-recover'),
    items: [
      item('rc-1', { kind: 'set', watches: ['watch'], watchPaths: ORIGINAL_FILES, done: (read) => ORIGINAL_FILES.every((p) => existsAt(read, p)) }),
      item('rc-2', { kind: 'single', watches: ['db'], dependsOn: ['rc-1'], done: (read) => read('db').imports.some((f) => lower(f.split(/[\\/]/).pop()!) === lower(PHASE_NAMES.cleanDump)) }),
      item('rc-3', { kind: 'single', watches: ['db'], done: (read) => !read('db').accounts.some((a) => a.user === PHASE_NAMES.rogueDbUser && a.host === PHASE_NAMES.rogueDbHost) }),
      item('rc-4', {
        kind: 'set',
        watches: ['db'],
        done: (read) => {
          const db = read('db');
          const rotated = (user: string) => db.accounts.some((a) => a.user === user && a.host === 'localhost' && a.rotated);
          return rotated('root') && rotated(PHASE_NAMES.dbSiteUser) && db.wpUsers.some((u) => u.login === PHASE_NAMES.wpAdminLogin && u.rotated);
        },
      }),
      item('rc-5', { kind: 'single', watches: ['discoveries'], dependsOn: ['rc-4'], done: (read) => discovered(read, DISCOVERY.wpKeysRotated) }),
      item('rc-6', { kind: 'discovery', watches: ['discoveries'], dependsOn: ['rc-3'], done: (read) => discovered(read, DISCOVERY.netstatClean) }),
    ],
  },
  {
    id: 's2-close',
    checkpoint: 's2-close',
    text: objectiveText('s2-close', true),
    items: [
      item('cl-1', {
        kind: 'single',
        watches: ['report'],
        done: (read) => {
          const r = read('report');
          return [r.who, r.what, r.where, r.why, r.how].every((f) => f.trim() !== '') && r.lessons.some((l) => l.trim() !== '') && r.submitted;
        },
      }),
      item('cl-2', { kind: 'single', watches: ['discoveries'], done: (read) => discovered(read, DISCOVERY.siteVerified) }),
    ],
  },
];

/** The objectives in play order. The first one that is not complete is the active one (stage2 Req 1.8). */
export const OBJECTIVES: readonly ObjectiveDef[] = [...phase1, ...phase2, ...phase3, ...phase4and5];

export const ALL_ITEMS: readonly ItemDef[] = OBJECTIVES.flatMap((o) => o.items);

/** Every text key the objectives use. */
export function objectiveTextKeys(): string[] {
  return OBJECTIVES.flatMap((o) => [o.text.title, o.text.narration, ...(o.text.outro ? [o.text.outro] : []), ...o.items.flatMap((i) => [i.text.goal, ...i.text.hints])]);
}
