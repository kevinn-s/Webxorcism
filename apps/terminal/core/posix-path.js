/**
 * Pure POSIX path logic and the mapping to the upstream drive-letter volume form.
 * No DOM, no host, no I/O. These functions are the ones with the formal properties in the spec
 * (round trips, totality, canonical output); `tests/terminal/posix-path.prop.test.ts` checks them.
 *
 * POSIX `/` is the root of drive `C:`. `/a/b` <-> `C:/a/b`. Other drives appear as `/mnt/<letter>`
 * (`/mnt/a/x` <-> `A:/x`); the name `mnt` directly under `C:` is reserved.
 */

import { err, ok } from './result.js';

/** A path segment: 1..255 UTF-16 units, not `.`/`..`, and none of `/ \ \0`. */
export function isValidSegment(s) {
  if (typeof s !== 'string' || s.length < 1 || s.length > 255) return false;
  if (s === '.' || s === '..') return false;
  return !/[/\\\0]/.test(s);
}

/**
 * Resolve a user-typed path against the current directory and home to a canonical absolute POSIX path.
 * Purely lexical: it never touches the volume, so it is total and case-preserving.
 * @param {string} cwd  canonical AbsPath
 * @param {string} input any string (empty resolves to cwd)
 * @param {string} home canonical AbsPath
 * @returns {string} canonical AbsPath
 */
export function resolvePath(cwd, input, home) {
  let raw = input;
  if (raw === '~') raw = home;
  else if (raw.startsWith('~/')) raw = home + raw.slice(1);
  const joined = raw.startsWith('/') ? raw : `${cwd}/${raw}`;
  const out = [];
  for (const seg of joined.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      out.pop();
      continue;
    }
    out.push(seg);
  }
  return '/' + out.join('/');
}

/**
 * Like `resolvePath`, but also accepts a Windows drive path (`C:\a\b`, `e:/x`), which maps through `toPosix`.
 * A drive path that cannot be mapped falls back to plain resolution so the caller sees an ordinary "no such file".
 * @param {string} cwd
 * @param {string} input
 * @param {string} home
 */
export function resolveUserPath(cwd, input, home) {
  if (DRIVE_RE.test(input)) {
    const r = toPosix(input);
    if (r.ok) return r.value;
  }
  return resolvePath(cwd, input, home);
}

/** Canonical parent of an AbsPath. `dirname('/')` is `/`. */
export function dirname(p) {
  if (p === '/') return '/';
  const i = p.lastIndexOf('/');
  return i <= 0 ? '/' : p.slice(0, i);
}

/** Last segment of an AbsPath. `basename('/')` is `''`. */
export function basename(p) {
  if (p === '/') return '';
  return p.slice(p.lastIndexOf('/') + 1);
}

const DRIVE_RE = /^([A-Za-z]):(?:[\\/](.*))?$/;

/**
 * POSIX AbsPath -> upstream VolumePath (`C:/a/b`). Reserved names under C: return EINVAL.
 * @param {string} p canonical AbsPath
 * @returns {{ ok: true, value: string } | { ok: false, error: import('./types.js').PathError }}
 */
export function toVolume(p) {
  const segs = p === '/' ? [] : p.slice(1).split('/');
  if (segs[0]?.toLowerCase() === 'mnt') {
    const letter = segs[1];
    if (!letter || !/^[a-z]$/i.test(letter) || letter.toLowerCase() === 'c')
      return err({ code: 'EINVAL', input: p, reason: 'reserved' });
    return ok(`${letter.toUpperCase()}:/${segs.slice(2).join('/')}`);
  }
  return ok(`C:/${segs.join('/')}`);
}

/**
 * Upstream VolumePath (accepts `/` or `\\`, any drive-letter case) -> canonical AbsPath.
 * @param {string} v
 * @returns {{ ok: true, value: string } | { ok: false, error: import('./types.js').PathError }}
 */
export function toPosix(v) {
  const m = DRIVE_RE.exec(v);
  if (!m) return err({ code: 'EINVAL', input: v, reason: 'no-drive' });
  const drive = m[1].toUpperCase();
  const segs = [];
  for (const seg of (m[2] ?? '').split(/[\\/]/)) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      segs.pop();
      continue;
    }
    if (!isValidSegment(seg)) return err({ code: 'EINVAL', input: v, reason: 'bad-segment' });
    segs.push(seg);
  }
  if (drive === 'C' && segs[0]?.toLowerCase() === 'mnt') return err({ code: 'EINVAL', input: v, reason: 'reserved' });
  const prefix = drive === 'C' ? [] : ['mnt', drive.toLowerCase()];
  const all = [...prefix, ...segs];
  return ok('/' + all.join('/'));
}

/** Case-insensitive canonical comparison (the upstream volume folds case the same way). */
export function samePath(a, b) {
  return a.toLowerCase() === b.toLowerCase();
}

/**
 * Display a path with a leading `~` when it is the home directory or inside it, the way bash renders a prompt.
 * @param {string} path canonical AbsPath
 * @param {string} home canonical AbsPath
 */
export function displayPath(path, home) {
  if (path === home) return '~';
  if (path.startsWith(home + '/')) return '~' + path.slice(home.length);
  return path;
}
