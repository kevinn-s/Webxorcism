/** Formatting helpers for the Log Viewer. */

/** 1240 -> "1,240". */
export function formatCount(n) {
  return Number(n).toLocaleString('en-US');
}

/** Byte size with grouping, and a KB hint for larger responses so the ~3.4 KB anomaly stands out. */
export function formatBytes(bytes) {
  if (bytes === 0) return '0';
  return formatCount(bytes);
}

/** "3,412 bytes (3.33 KB)" for the detail pane. */
export function describeBytes(bytes) {
  if (bytes === 0) return '0 bytes';
  const kb = bytes / 1024;
  return `${formatCount(bytes)} bytes (${kb.toFixed(2)} KB)`;
}

/** Status band used for colour coding: ok (2xx), redirect (3xx), warn (4xx), error (5xx). */
export function statusBand(status) {
  if (status >= 200 && status < 300) return 'ok';
  if (status >= 300 && status < 400) return 'redirect';
  if (status >= 400 && status < 500) return 'warn';
  return 'error';
}
