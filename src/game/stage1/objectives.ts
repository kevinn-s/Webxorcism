/**
 * The Stage 1 objectives (plot steps 1 to 26): structure only, like `stage2/objectives.ts`. The words are in
 * `text/objectives.json`, found by key.
 *
 * A checkpoint is the state after its objective, so an objective's `checkpoint` is the next one's start. The
 * first objective has no checkpoint before it: a new game starts at `s1-start`.
 *
 * Judgements come from the Log Viewer's flags (`logFlags`), discoveries the Terminal records, the disk (`watch`),
 * the sim (`network`, `services`) and the flags the Stage 1 runtime sets. Opening a window never completes an item.
 */
import { ENTRIES } from '../../../apps/log-viewer/data/access-log.js';
import type { ItemDef, ObjectiveDef, Read } from '../../core/objectives/types';
import { DISCOVERY } from '../stage2/discoveries';
import { NETWORK } from '../stage2/story';
import { itemText, objectiveText } from '../stage2/text/keys';
import { HORROR_SEEN_FLAG } from './site';
import { BACKDOOR, PLUGIN_DIR, WEBSHELL_RECENT, WEBSHELL_STOMPED } from './webroot';

type SelectorName = Parameters<Read>[0];

interface ItemSpec {
  kind: ItemDef['kind'];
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

const discovered = (read: Read, id: string) => read('discoveries')[id] !== undefined;
const goneAt = (read: Read, path: string) => read('watch')[path]?.exists === false;

// ---------------------------------------------------------------------------------------------------------
// The log lines the player is asked to flag, found in the same file the Log Viewer shows

interface Row {
  line: number;
  ip: string;
  method: string;
  path: string;
  status: number;
  bytes: number;
}
const rows = ENTRIES as unknown as readonly Row[];
const flagId = (r: Row) => `line-${r.line}`;
const fromAttacker = (r: Row) => r.ip === NETWORK.attackerIp;
/** The wp-config read through the plugin: a stream wrapper in the query, status 200, the 3,412 bytes (plot step 5). */
export const LFI_ROWS = rows.filter((r) => fromAttacker(r) && r.path.includes('php://filter') && r.status === 200 && r.bytes === 3412).map(flagId);
/** Every command the attacker sent through the plugin (plot step 7). */
export const COMMAND_ROWS = rows.filter((r) => fromAttacker(r) && r.path.includes('cmd=')).map(flagId);
/** The rogue admin's login (plot step 8). */
export const LOGIN_ROWS = rows.filter((r) => r.ip === NETWORK.rogueAdminIp && r.method === 'POST' && r.path.startsWith('/wp-login.php') && r.status === 302).map(flagId);

const flagged = (read: Read, id: string) => read('logFlags')[id] === true;

// ---------------------------------------------------------------------------------------------------------

const WEB_SERVER = 'apache2';
const webServerRunning = (read: Read) => read('services').some((s) => s.name.toLowerCase() === WEB_SERVER && s.running);

export const STAGE1_OBJECTIVES: readonly ObjectiveDef[] = [
  {
    id: 's1-site',
    checkpoint: 's1-freeze',
    text: objectiveText('s1-site'),
    items: [item('si-1', { kind: 'single', watches: ['flags'], done: (read) => read('flags')[HORROR_SEEN_FLAG] === true })],
  },
  {
    id: 's1-contain',
    checkpoint: 's1-contain',
    text: objectiveText('s1-contain'),
    items: [
      item('co-1', {
        kind: 'single',
        watches: ['network', 'services'],
        // Cut off from outside, with the web server still answering on this machine (plot step 3).
        done: (read) => (!read('network').link.plugged || !read('network').adapter.enabled) && webServerRunning(read),
      }),
    ],
  },
  {
    id: 's1-logs',
    checkpoint: 's1-logs',
    text: objectiveText('s1-logs'),
    items: [
      item('lg-1', { kind: 'single', watches: ['logFlags'], done: (read) => LFI_ROWS.some((id) => flagged(read, id)) }),
      item('lg-2', { kind: 'set', watches: ['logFlags'], dependsOn: ['lg-1'], done: (read) => COMMAND_ROWS.length > 0 && COMMAND_ROWS.every((id) => flagged(read, id)) }),
      item('lg-3', { kind: 'single', watches: ['logFlags'], dependsOn: ['lg-2'], done: (read) => LOGIN_ROWS.some((id) => flagged(read, id)) }),
    ],
  },
  {
    id: 's1-plugin',
    checkpoint: 's1-plugin',
    text: objectiveText('s1-plugin'),
    items: [
      item('pl-1', { kind: 'single', watches: ['watch'], watchPaths: [PLUGIN_DIR], done: (read) => goneAt(read, PLUGIN_DIR) }),
      item('pl-2', { kind: 'single', watches: ['watch'], watchPaths: [BACKDOOR], done: (read) => goneAt(read, BACKDOOR) }),
      item('pl-3', { kind: 'single', watches: ['flags'], dependsOn: ['pl-1'], done: (read) => read('flags')['stage1:features-disabled'] === true }),
    ],
  },
  {
    id: 's1-database',
    checkpoint: 's1-database',
    text: objectiveText('s1-database'),
    items: [
      item('db-1', { kind: 'discovery', watches: ['discoveries'], done: (read) => discovered(read, DISCOVERY.dbUsers) }),
      item('db-2', { kind: 'discovery', watches: ['discoveries'], done: (read) => discovered(read, DISCOVERY.dbPosts) }),
      item('db-3', { kind: 'discovery', watches: ['discoveries'], done: (read) => discovered(read, DISCOVERY.dbAccounts) }),
    ],
  },
  {
    id: 's1-webshells',
    checkpoint: 's1-haunting',
    text: objectiveText('s1-webshells'),
    items: [
      item('ws-1', { kind: 'single', watches: ['watch'], watchPaths: [WEBSHELL_RECENT], done: (read) => goneAt(read, WEBSHELL_RECENT) }),
      item('ws-2', { kind: 'single', watches: ['watch'], watchPaths: [WEBSHELL_STOMPED], done: (read) => goneAt(read, WEBSHELL_STOMPED) }),
    ],
  },
  {
    id: 's1-haunting',
    checkpoint: 's1-climax',
    text: objectiveText('s1-haunting'),
    items: [
      item('ha-1', { kind: 'single', watches: ['services'], done: (read) => !webServerRunning(read) }),
      item('ha-2', { kind: 'discovery', watches: ['discoveries'], dependsOn: ['ha-1'], done: (read) => discovered(read, DISCOVERY.folderHeld) }),
      item('ha-3', {
        kind: 'discovery',
        watches: ['discoveries'],
        dependsOn: ['ha-2'],
        done: (read) => Object.keys(read('discoveries')).some((id) => id.startsWith('haunt:reply:')),
      }),
    ],
  },
  {
    id: 's1-escape',
    checkpoint: 's1-complete',
    text: objectiveText('s1-escape'),
    items: [item('es-1', { kind: 'single', watches: ['flags'], done: (read) => read('flags')['stage1:complete'] === true })],
  },
];

export const STAGE1_ITEMS: readonly ItemDef[] = STAGE1_OBJECTIVES.flatMap((o) => o.items);
