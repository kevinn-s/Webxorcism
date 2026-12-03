/**
 * A compact in-memory stand-in for the upstream Win98 volume, matching the subset of its API that the PosixFs
 * adapter uses (vendor/win98/packages/core/index.js at the pinned commit): case-insensitive keys, uppercase
 * drive, forward slashes, directories-first listing, read-only enforcement, Recycle-Bin-style delete.
 * Used by the Terminal tests so they exercise the real adapter without a browser.
 */

function normalizePath(input = 'C:/') {
  let p = String(input).replaceAll('\\', '/').replace(/\/+/g, '/');
  if (!/^[a-z]:/i.test(p)) p = 'C:/' + p.replace(/^\//, '');
  const drive = p.slice(0, 2).toUpperCase();
  const parts = [];
  for (const part of p.slice(2).split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return drive + '/' + parts.join('/');
}
const parentPath = p => {
  p = normalizePath(p);
  const i = p.lastIndexOf('/');
  return i <= 2 ? p.slice(0, 3) : p.slice(0, i);
};
const basename = p => normalizePath(p).split('/').pop() || normalizePath(p);
const key = p => normalizePath(p).toLowerCase();

export class FakeVolume {
  constructor() {
    this.entries = new Map();
    this.mkdir('C:/', { recursive: true });
  }
  exists(path) {
    return this.entries.has(key(path));
  }
  stat(path) {
    const e = this.entries.get(key(path));
    return e ? { ...e } : null;
  }
  read(path) {
    const e = this.entries.get(key(path));
    return !e || e.type === 'directory' ? null : e.content ?? '';
  }
  list(path = 'C:/') {
    const k = key(path);
    return [...this.entries.values()]
      .filter(e => key(e.path) !== k && key(parentPath(e.path)) === k)
      .map(e => ({ ...e }))
      .sort((a, b) => (a.type === b.type ? 0 : a.type === 'directory' ? -1 : 1) || a.name.localeCompare(b.name));
  }
  validateName(path) {
    const n = basename(path);
    if (path.length > 3 && (!n || /[<>:"|?*\x00-\x1f]/.test(n) || /[. ]$/.test(n)))
      throw new Error('The file name cannot contain: \\ / : * ? " < > |');
  }
  setTimes(path, times = {}) {
    const e = this.entries.get(key(path));
    if (!e) throw new Error('The file or folder could not be found.');
    for (const name of ['modified', 'created']) {
      if (!Object.hasOwn(times, name)) continue;
      if (!Number.isFinite(times[name])) throw new Error('A time must be a number of milliseconds.');
      e[name] = times[name];
    }
    return { ...e };
  }
  mkdir(path, { recursive = false } = {}) {
    path = normalizePath(path);
    this.validateName(path);
    if (this.exists(path)) {
      if (this.stat(path).type !== 'directory') throw new Error('A file with that name already exists.');
      return this.stat(path);
    }
    if (path.length > 3) {
      const parent = parentPath(path);
      if (!this.exists(parent) && recursive) this.mkdir(parent, { recursive: true });
      if (this.stat(parent)?.type !== 'directory') throw new Error('The destination folder does not exist.');
    }
    const now = Date.now();
    const e = { path, name: basename(path), type: 'directory', created: now, modified: now, size: 0 };
    this.entries.set(key(path), e);
    return { ...e };
  }
  write(path, content, options = {}) {
    path = normalizePath(path);
    this.validateName(path);
    const parent = this.stat(parentPath(path));
    if (!parent || parent.type !== 'directory') throw new Error('The destination folder does not exist.');
    const old = this.stat(path);
    if (old?.type === 'directory') throw new Error('A folder has this name.');
    if (old?.readonly) throw new Error('Access denied: ' + old.name + ' is read-only.');
    const text = String(content ?? '');
    const now = Date.now();
    const e = {
      ...old,
      path,
      name: basename(path),
      type: 'file',
      content: text,
      mime: options.mime || old?.mime || 'text/plain',
      created: old?.created || now,
      modified: now,
      size: text.length,
    };
    this.entries.set(key(path), e);
    return { ...e };
  }
  setAttributes(path, attributes = {}) {
    const original = this.entries.get(key(path));
    if (!original) throw new Error('The file or folder could not be found.');
    const next = { ...original };
    for (const name of ['readonly', 'hidden', 'system', 'archive'])
      if (Object.hasOwn(attributes, name)) next[name] = !!attributes[name];
    this.entries.set(key(path), next);
    return { ...next };
  }
  delete(path) {
    path = normalizePath(path);
    if (path.length <= 3) throw new Error('The root of a disk cannot be deleted.');
    const target = key(path);
    const entries = [...this.entries.values()].filter(e => key(e.path) === target || key(e.path).startsWith(target + '/'));
    if (!entries.length) throw new Error('The file or folder could not be found.');
    const protectedEntry = entries.find(e => e.readonly);
    if (protectedEntry) throw new Error('Access denied: ' + protectedEntry.name + ' is read-only.');
    for (const e of entries) this.entries.delete(key(e.path));
  }
  move(from, to, { overwrite = false } = {}) {
    from = normalizePath(from);
    to = normalizePath(to);
    const root = this.stat(from);
    if (!root) throw new Error('The source file could not be found.');
    const fromKey = key(from);
    const toKey = key(to);
    if (fromKey === toKey) return { ...root };
    if (this.stat(parentPath(to))?.type !== 'directory') throw new Error('The destination folder does not exist.');
    const existing = this.stat(to);
    if (existing && !overwrite) throw new Error('The destination already exists.');
    const source = [...this.entries.values()].filter(e => key(e.path) === fromKey || key(e.path).startsWith(fromKey + '/'));
    const now = Date.now();
    const planned = source.map(entry => ({ ...entry, path: to + entry.path.slice(from.length), name: basename(to + entry.path.slice(from.length)), modified: entry.modified || now }));
    for (const entry of source) this.entries.delete(key(entry.path));
    for (const entry of planned) this.entries.set(key(entry.path), entry);
    return this.stat(to);
  }
  async flush() {}
}
