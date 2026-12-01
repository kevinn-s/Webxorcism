/**
 * Shared JSDoc typedefs for the Terminal core. This module exports nothing at runtime; it exists so the other
 * core files and the TypeScript checker (allowJs) agree on the shapes described in the spec's Data Models.
 */

/**
 * @typedef {'ENOENT'|'ENOTDIR'|'EISDIR'|'EEXIST'|'ENOTEMPTY'|'EACCES'|'EINVAL'|'EBUSY'|'EBINARY'|'EIO'} FsErrorCode
 * @typedef {'read'|'write'|'mkdir'|'remove'|'move'|'chmod'|'list'|'stat'} FsOp
 * @typedef {{ code: FsErrorCode, path: string, op: FsOp, detail?: string }} FsError
 * @typedef {{ code: 'EINVAL', input: string, reason: 'no-drive'|'bad-drive'|'bad-segment'|'reserved' }} PathError
 * @typedef {'file'|'dir'} NodeKind
 *
 * @typedef {Object} NodeInfo
 * @property {string} path     POSIX absolute path
 * @property {string} name     display name (case preserved)
 * @property {NodeKind} kind
 * @property {number} size     bytes for files; child count for directories
 * @property {number} mtime    epoch ms
 * @property {boolean} readOnly
 * @property {boolean} hidden
 * @property {boolean} binary  content is a data: URL
 * @property {string|null} mime
 *
 * @typedef {{ t: 'word', value: string, col: number } | { t: 'op', value: '|'|'&&'|'||'|';'|'>'|'>>', col: number }} Token
 * @typedef {{ argv: string[], redirects: { op: '>'|'>>', target: string }[] }} SimpleCommand
 * @typedef {{ commands: SimpleCommand[] }} Pipeline
 * @typedef {{ first: Pipeline, rest: { op: '&&'|'||', pipeline: Pipeline }[] }} AndOr
 * @typedef {{ items: AndOr[] }} Script
 * @typedef {{ message: string, col: number }} ShellSyntaxError
 */

export { };

