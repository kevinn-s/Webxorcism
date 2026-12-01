/**
 * Result<T, E> helpers, shared across the Terminal's pure core.
 * A result is either `{ ok: true, value }` or `{ ok: false, error }`; no function in core/ throws for an
 * expected failure (missing file, bad path, syntax error). Only truly unexpected host faults surface as EIO.
 */

/** @template T @param {T} value @returns {{ ok: true, value: T }} */
export const ok = value => ({ ok: true, value });

/** @template E @param {E} error @returns {{ ok: false, error: E }} */
export const err = error => ({ ok: false, error });

/**
 * Build an FsError.
 * @param {import('./types.js').FsErrorCode} code
 * @param {string} path  POSIX path the operation targeted
 * @param {import('./types.js').FsOp} op
 * @param {string} [detail]
 */
export const fsError = (code, path, op, detail) => err({ code, path, op, ...(detail ? { detail } : {}) });

/**
 * Format an FsError the way a bash tool would print it on stderr, e.g. `cat: /x: No such file or directory`.
 * @param {string} tool command name shown first (`cat`, `ls`, ...)
 * @param {import('./types.js').FsError} e
 */
export function formatFsError(tool, e) {
  const name = e.path;
  switch (e.code) {
    case 'ENOENT':
      return `${tool}: ${name}: No such file or directory`;
    case 'ENOTDIR':
      return `${tool}: ${name}: Not a directory`;
    case 'EISDIR':
      return `${tool}: ${name}: Is a directory`;
    case 'EEXIST':
      return `${tool}: ${name}: File exists`;
    case 'ENOTEMPTY':
      return `${tool}: ${name}: Directory not empty`;
    case 'EACCES':
      return `${tool}: ${name}: Permission denied`;
    case 'EBUSY':
      return `${tool}: ${name}: Device or resource busy`;
    case 'EBINARY':
      return `${tool}: ${name}: binary file`;
    case 'EINVAL':
      return `${tool}: ${name}: Invalid argument${e.detail ? ` (${e.detail})` : ''}`;
    default:
      return `${tool}: ${name}: Input/output error${e.detail ? ` (${e.detail})` : ''}`;
  }
}
