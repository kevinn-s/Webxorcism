/** Formatting helpers for the Forensic Viewer. */

export function formatCount(n) {
  return Number(n).toLocaleString('en-US');
}

/** Human size with a byte count, e.g. "1.4 KB (1,432 bytes)". */
export function formatSize(bytes) {
  if (bytes === null || bytes === undefined) return '';
  if (bytes < 1024) return `${formatCount(bytes)} bytes`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB (${formatCount(bytes)} bytes)`;
  return `${(kb / 1024).toFixed(1)} MB (${formatCount(bytes)} bytes)`;
}

/** Short size for the table column, e.g. "1.4 KB". */
export function shortSize(bytes) {
  if (bytes === null || bytes === undefined) return '';
  if (bytes < 1024) return `${formatCount(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}
