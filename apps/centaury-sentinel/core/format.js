/** Shown wherever a number is unknown. A real zero is shown as 0, never as this. */
export const NO_VALUE = '\u2014';

const pad = (n, width = 2) => String(n).padStart(width, '0');

/**
 * `YYYY-MM-DD HH:MM:SS.mmm` in local time or UTC.
 * @param {number | null | undefined} ms epoch milliseconds
 * @param {'local' | 'utc'} [zone]
 */
export function formatTimestamp(ms, zone = 'local') {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return NO_VALUE;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return NO_VALUE;
  if (zone === 'utc') {
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}.${pad(d.getUTCMilliseconds(), 3)}`;
  }
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

/** Same as formatTimestamp without milliseconds, for compact lists. */
export function formatTimestampShort(ms, zone = 'local') {
  const full = formatTimestamp(ms, zone);
  return full === NO_VALUE ? full : full.slice(0, 19);
}

/** @param {number | null | undefined} n */
export function formatCount(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return NO_VALUE;
  return Math.round(n).toLocaleString('en-US');
}

/** Value for `<input type="datetime-local">` (local wall time, minute precision). */
export function toLocalInputValue(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Parse a `datetime-local` value; returns null when empty or invalid. */
export function parseLocalInputValue(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return null;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms;
}

/** Cut long text for table cells. The full text stays available in the inspector. */
export function truncate(text, max = 200) {
  const s = String(text ?? '');
  return s.length > max ? `${s.slice(0, max - 1)}\u2026` : s;
}

/** Case-insensitive substring match used by the filter boxes. */
export function matchesText(haystack, needle) {
  const n = String(needle || '').trim().toLowerCase();
  if (!n) return true;
  return String(haystack ?? '').toLowerCase().includes(n);
}
