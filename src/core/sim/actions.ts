/**
 * Named sim actions (Core Req 14.1) and their validation. The sim changes only through these.
 * `parseSimAction` is total: it is used on the saved action log and on any action that crosses a trust boundary.
 */
import type { BootMode } from './model';

export type SimAction =
  | { t: 'power/on' }
  | { t: 'power/off' }
  | { t: 'boot'; mode: BootMode }
  | { t: 'net/set-lan'; plugged: boolean }
  | { t: 'net/set-adapter'; enabled: boolean }
  | { t: 'fw/set'; on?: boolean; blockAllExceptions?: boolean }
  | { t: 'fw/set-rule-enabled'; id: string; enabled: boolean }
  | { t: 'fw/delete-rule'; id: string }
  | { t: 'proc/end'; pid: number; by: 'gui' | 'kill' }
  | { t: 'proc/spawn'; pid: number; count: number }
  | { t: 'service/start'; name: string }
  | { t: 'service/stop'; name: string }
  | { t: 'service/delete'; name: string }
  | { t: 'task/delete'; name: string }
  | { t: 'reg/delete-value'; key: string; name: string }
  | { t: 'reg/delete-entry'; key: string; name: string; entry: string }
  | { t: 'account/delete'; name: string }
  | { t: 'hosts/set-from-text'; text: string }
  | { t: 'drive/mount'; letter: string }
  | { t: 'drive/unmount'; letter: string }
  | { t: 'binary/attrib'; path: string; readonly?: boolean; system?: boolean; hidden?: boolean }
  | { t: 'binary/delete'; path: string }
  | { t: 'sample/keep'; path: string }
  | { t: 'repair/take-ownership'; path: string }
  | { t: 'repair/unlock-dir'; path: string }
  | { t: 'repair/sfc' }
  | { t: 'repair/chkdsk' }
  | { t: 'repair/bootrec' }
  | { t: 'damage/apply'; systemFiles: readonly string[]; diskErrors: number; bootSector: boolean; lockedDirs: readonly string[] }
  | { t: 'db/drop-user'; user: string; host: string }
  | { t: 'db/set-password'; user: string; host: string }
  | { t: 'db/wp-password'; login: string }
  | { t: 'db/import'; file: string };

export type SimActionType = SimAction['t'];

export const SIM_ACTION_TYPES: readonly SimActionType[] = [
  'power/on', 'power/off', 'boot', 'net/set-lan', 'net/set-adapter', 'fw/set', 'fw/set-rule-enabled', 'fw/delete-rule',
  'proc/end', 'proc/spawn', 'service/start', 'service/stop', 'service/delete', 'task/delete', 'reg/delete-value', 'reg/delete-entry', 'account/delete',
  'hosts/set-from-text', 'drive/mount', 'drive/unmount', 'binary/attrib', 'binary/delete', 'sample/keep',
  'repair/take-ownership', 'repair/unlock-dir', 'repair/sfc', 'repair/chkdsk', 'repair/bootrec', 'damage/apply',
  'db/drop-user', 'db/set-password', 'db/wp-password', 'db/import',
];

export const MAX_SIM_LOG = 5000;
/** The most processes one `proc/spawn` may add. */
export const MAX_SPAWN = 50;
/** The most paths `damage/apply` may list in one field. */
export const MAX_DAMAGE_ITEMS = 50;
const MAX_NAME = 260;
const MAX_HOSTS_TEXT = 8000;

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const str = (x: unknown, max = MAX_NAME): x is string => typeof x === 'string' && x.length > 0 && x.length <= max && !x.includes('\0');
const bool = (x: unknown): x is boolean => typeof x === 'boolean';
const optBool = (x: unknown) => x === undefined || bool(x);

export type ParsedSimAction = { ok: true; action: SimAction } | { ok: false; reason: string };

export function parseSimAction(x: unknown): ParsedSimAction {
  if (!isObj(x) || typeof x.t !== 'string') return { ok: false, reason: 'not an action' };
  const bad = (field: string): ParsedSimAction => ({ ok: false, reason: `${x.t}: invalid ${field}` });
  const t = x.t as SimActionType;
  switch (t) {
    case 'power/on':
    case 'power/off':
    case 'repair/sfc':
    case 'repair/chkdsk':
    case 'repair/bootrec':
      return { ok: true, action: { t } };
    case 'boot':
      return x.mode === 'normal' || x.mode === 'safe' ? { ok: true, action: { t, mode: x.mode } } : bad('mode');
    case 'net/set-lan':
      return bool(x.plugged) ? { ok: true, action: { t, plugged: x.plugged } } : bad('plugged');
    case 'net/set-adapter':
      return bool(x.enabled) ? { ok: true, action: { t, enabled: x.enabled } } : bad('enabled');
    case 'fw/set': {
      if (!optBool(x.on) || !optBool(x.blockAllExceptions)) return bad('flag');
      const action: SimAction = { t };
      if (x.on !== undefined) action.on = x.on as boolean;
      if (x.blockAllExceptions !== undefined) action.blockAllExceptions = x.blockAllExceptions as boolean;
      return { ok: true, action };
    }
    case 'fw/set-rule-enabled':
      if (!str(x.id)) return bad('id');
      return bool(x.enabled) ? { ok: true, action: { t, id: x.id, enabled: x.enabled } } : bad('enabled');
    case 'fw/delete-rule':
      return str(x.id) ? { ok: true, action: { t, id: x.id } } : bad('id');
    case 'proc/end':
      if (typeof x.pid !== 'number' || !Number.isInteger(x.pid) || x.pid < 0) return bad('pid');
      return x.by === 'gui' || x.by === 'kill' ? { ok: true, action: { t, pid: x.pid, by: x.by } } : bad('by');
    case 'proc/spawn':
      if (typeof x.pid !== 'number' || !Number.isInteger(x.pid) || x.pid < 0) return bad('pid');
      return typeof x.count === 'number' && Number.isInteger(x.count) && x.count >= 1 && x.count <= MAX_SPAWN ? { ok: true, action: { t, pid: x.pid, count: x.count } } : bad('count');
    case 'service/start':
    case 'service/stop':
    case 'service/delete':
    case 'task/delete':
    case 'account/delete':
      return str(x.name) ? { ok: true, action: { t, name: x.name } } : bad('name');
    case 'reg/delete-value':
      if (!str(x.key)) return bad('key');
      return str(x.name) ? { ok: true, action: { t, key: x.key, name: x.name } } : bad('name');
    case 'reg/delete-entry':
      if (!str(x.key)) return bad('key');
      if (!str(x.name)) return bad('name');
      return str(x.entry) ? { ok: true, action: { t, key: x.key, name: x.name, entry: x.entry } } : bad('entry');
    case 'hosts/set-from-text':
      return typeof x.text === 'string' && x.text.length <= MAX_HOSTS_TEXT && !x.text.includes('\0') ? { ok: true, action: { t, text: x.text } } : bad('text');
    case 'drive/mount':
    case 'drive/unmount':
      return typeof x.letter === 'string' && /^[A-Za-z]$/.test(x.letter) ? { ok: true, action: { t, letter: x.letter.toUpperCase() } } : bad('letter');
    case 'binary/attrib': {
      if (!str(x.path)) return bad('path');
      if (!optBool(x.readonly) || !optBool(x.system) || !optBool(x.hidden)) return bad('attribute');
      const action: SimAction = { t, path: x.path };
      if (x.readonly !== undefined) action.readonly = x.readonly as boolean;
      if (x.system !== undefined) action.system = x.system as boolean;
      if (x.hidden !== undefined) action.hidden = x.hidden as boolean;
      return { ok: true, action };
    }
    case 'binary/delete':
    case 'sample/keep':
    case 'repair/take-ownership':
    case 'repair/unlock-dir':
      return str(x.path) ? { ok: true, action: { t, path: x.path } } : bad('path');
    case 'damage/apply': {
      const list = (v: unknown): v is string[] => Array.isArray(v) && v.length <= MAX_DAMAGE_ITEMS && v.every((p) => str(p));
      if (!list(x.systemFiles)) return bad('systemFiles');
      if (!list(x.lockedDirs)) return bad('lockedDirs');
      if (typeof x.diskErrors !== 'number' || !Number.isInteger(x.diskErrors) || x.diskErrors < 0 || x.diskErrors > 1000) return bad('diskErrors');
      if (!bool(x.bootSector)) return bad('bootSector');
      return { ok: true, action: { t, systemFiles: [...x.systemFiles], diskErrors: x.diskErrors, bootSector: x.bootSector, lockedDirs: [...x.lockedDirs] } };
    }
    case 'db/drop-user':
    case 'db/set-password':
      if (!str(x.user, 64)) return bad('user');
      return str(x.host, 255) ? { ok: true, action: { t, user: x.user, host: x.host } } : bad('host');
    case 'db/wp-password':
      return str(x.login, 64) ? { ok: true, action: { t, login: x.login } } : bad('login');
    case 'db/import':
      return str(x.file) ? { ok: true, action: { t, file: x.file } } : bad('file');
    default:
      return { ok: false, reason: `unknown action ${String(x.t).slice(0, 40)}` };
  }
}

/** Keep the valid actions of a saved log, in order, capped at MAX_SIM_LOG. */
export function decodeSimLog(x: unknown): SimAction[] {
  if (!Array.isArray(x)) return [];
  const out: SimAction[] = [];
  for (const raw of x.slice(0, MAX_SIM_LOG)) {
    const parsed = parseSimAction(raw);
    if (parsed.ok) out.push(parsed.action);
  }
  return out;
}
