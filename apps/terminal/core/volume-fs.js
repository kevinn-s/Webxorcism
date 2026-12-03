/**
 * PosixFs adapter: presents the upstream case-insensitive, drive-letter volume as a POSIX tree.
 * It converts paths, calls the upstream volume, turns upstream exceptions or `null` results into FsError
 * codes, and never throws. The only permission is upstream's read-only flag; there is a single user (`op`).
 *
 * The upstream volume API used here (confirmed against vendor/win98/packages/core/index.js at the pinned
 * commit): `stat`, `read`, `list`, `exists`, `mkdir({recursive})`, `write`, `delete({permanent})`,
 * `move`, `setAttributes({readonly})`, `flush()`.
 */

import { ok, fsError } from './result.js';
import { toVolume, toPosix, dirname, basename } from './posix-path.js';

/** Map an upstream error message to the closest FsError code. Defaults to EIO for anything unrecognised. */
function classify(message) {
  const m = String(message || '');
  if (/read-only|Access denied/i.test(m)) return 'EACCES';
  if (/already exists/i.test(m)) return 'EEXIST';
  if (/folder has this name/i.test(m)) return 'EISDIR';
  if (/does not exist|could not be found|cannot find/i.test(m)) return 'ENOENT';
  if (/cannot contain|cannot be deleted|roots cannot/i.test(m)) return 'EINVAL';
  return 'EIO';
}

/**
 * Build a NodeInfo from an upstream entry.
 * @param {any} vol the upstream volume (for directory child counts)
 * @param {any} entry upstream entry
 * @returns {import('./types.js').NodeInfo}
 */
function toNode(vol, entry) {
  const posix = toPosix(entry.path);
  const kind = entry.type === 'directory' ? 'dir' : 'file';
  const content = typeof entry.content === 'string' ? entry.content : '';
  const binary = content.startsWith('data:');
  let size;
  if (kind === 'dir') size = vol.list(entry.path).length;
  else size = typeof entry.size === 'number' ? entry.size : content.length;
  return {
    path: posix.ok ? posix.value : entry.path,
    name: entry.name,
    kind,
    size,
    mtime: typeof entry.modified === 'number' ? entry.modified : 0,
    readOnly: !!entry.readonly,
    hidden: !!entry.hidden || entry.name.startsWith('.'),
    binary,
    mime: entry.mime ?? null,
  };
}

const ROOT_NODE = {
  path: '/',
  name: '',
  kind: 'dir',
  size: 0,
  mtime: 0,
  readOnly: false,
  hidden: false,
  binary: false,
  mime: null,
};

/**
 * @param {any} vol upstream volume (`sys.vfs`)
 * @returns {import('./types.js').PosixFs}
 */
export function createPosixFs(vol) {
  /** Resolve an AbsPath to a VolumePath or return the matching FsError. */
  const vpath = (path, op) => {
    const v = toVolume(path);
    return v.ok ? ok(v.value) : fsError('EINVAL', path, op, v.error.reason);
  };

  const stat = path => {
    if (path === '/') return ok({ ...ROOT_NODE, size: vol.list('C:/').length });
    const v = vpath(path, 'stat');
    if (!v.ok) return v;
    const e = vol.stat(v.value);
    if (!e) return fsError('ENOENT', path, 'stat');
    return ok(toNode(vol, e));
  };

  const exists = path => {
    const v = toVolume(path);
    return v.ok && vol.exists(v.value);
  };

  const readdir = path => {
    const s = stat(path);
    if (!s.ok) return s;
    if (s.value.kind !== 'dir') return fsError('ENOTDIR', path, 'list');
    const v = toVolume(path);
    const entries = vol.list(v.value).map(e => toNode(vol, e));
    entries.sort(
      (a, b) =>
        a.name.toLowerCase().localeCompare(b.name.toLowerCase(), undefined, { numeric: true }) ||
        (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
    );
    return ok(entries);
  };

  const readFile = path => {
    const v = vpath(path, 'read');
    if (!v.ok) return v;
    const e = vol.stat(v.value);
    if (!e) return fsError('ENOENT', path, 'read');
    if (e.type === 'directory') return fsError('EISDIR', path, 'read');
    const content = typeof e.content === 'string' ? e.content : '';
    if (content.startsWith('data:')) return fsError('EBINARY', path, 'read');
    return ok(content);
  };

  const writeFile = (path, content, opts = {}) => {
    if (path === '/') return fsError('EISDIR', path, 'write');
    const v = vpath(path, 'write');
    if (!v.ok) return v;
    const parent = vol.stat(toVolume(dirname(path)).value);
    if (!parent) return fsError('ENOENT', path, 'write');
    if (parent.type !== 'directory') return fsError('ENOTDIR', path, 'write');
    const existing = vol.stat(v.value);
    if (existing?.type === 'directory') return fsError('EISDIR', path, 'write');
    if (existing?.readonly) return fsError('EACCES', path, 'write');
    if (existing && typeof existing.content === 'string' && existing.content.startsWith('data:') && opts.append)
      return fsError('EBINARY', path, 'write');
    const next = opts.append && existing ? (existing.content ?? '') + content : content;
    try {
      vol.write(v.value, next);
    } catch (e) {
      return fsError(classify(e?.message), path, 'write', String(e?.message ?? e));
    }
    return ok(undefined);
  };

  const mkdir = (path, opts = {}) => {
    const v = vpath(path, 'mkdir');
    if (!v.ok) return v;
    if (!opts.parents && vol.exists(v.value)) return fsError('EEXIST', path, 'mkdir');
    try {
      vol.mkdir(v.value, { recursive: !!opts.parents });
    } catch (e) {
      return fsError(classify(e?.message), path, 'mkdir', String(e?.message ?? e));
    }
    return ok(undefined);
  };

  const remove = (path, opts = {}) => {
    const v = vpath(path, 'remove');
    if (!v.ok) return v;
    const e = vol.stat(v.value);
    if (!e) return fsError('ENOENT', path, 'remove');
    if (e.type === 'directory' && !opts.recursive && vol.list(v.value).length > 0)
      return fsError('ENOTEMPTY', path, 'remove');
    try {
      vol.delete(v.value);
    } catch (err) {
      return fsError(classify(err?.message), path, 'remove', String(err?.message ?? err));
    }
    return ok(undefined);
  };

  const move = (from, to) => {
    const vf = vpath(from, 'move');
    if (!vf.ok) return vf;
    const vt = vpath(to, 'move');
    if (!vt.ok) return vt;
    if (!vol.exists(vf.value)) return fsError('ENOENT', from, 'move');
    try {
      vol.move(vf.value, vt.value, { overwrite: true });
    } catch (e) {
      return fsError(classify(e?.message), to, 'move', String(e?.message ?? e));
    }
    return ok(undefined);
  };

  const setReadOnly = (path, readOnly) => {
    const v = vpath(path, 'chmod');
    if (!v.ok) return v;
    if (typeof vol.setAttributes !== 'function') return fsError('EINVAL', path, 'chmod', 'not supported');
    if (!vol.exists(v.value)) return fsError('ENOENT', path, 'chmod');
    try {
      vol.setAttributes(v.value, { readonly: readOnly });
    } catch (e) {
      return fsError(classify(e?.message), path, 'chmod', String(e?.message ?? e));
    }
    return ok(undefined);
  };

  /** Set a file's modified time (epoch ms). Needs the volume's `setTimes` (vendor patch P-05). */
  const setTimes = (path, modified) => {
    const v = vpath(path, 'chmod');
    if (!v.ok) return v;
    if (typeof vol.setTimes !== 'function') return fsError('EINVAL', path, 'chmod', 'not supported');
    if (!vol.exists(v.value)) return fsError('ENOENT', path, 'chmod');
    try {
      vol.setTimes(v.value, { modified });
    } catch (e) {
      return fsError(classify(e?.message), path, 'chmod', String(e?.message ?? e));
    }
    return ok(undefined);
  };

  const flush = async () => {
    if (typeof vol.flush === 'function') await vol.flush();
  };

  return { stat, exists, readdir, readFile, writeFile, mkdir, remove, move, setReadOnly, setTimes, flush };
}

export { dirname, basename };
