import { severityRank } from './severity.js';

export const GROUPINGS = Object.freeze([
  { id: 'none', label: 'No grouping' },
  { id: 'minute', label: 'Minute' },
  { id: 'hour', label: 'Hour' },
  { id: 'day', label: 'Day' }
]);

const pad = n => String(n).padStart(2, '0');

/**
 * Start of the time bucket that contains `ms`.
 * @param {number} ms
 * @param {'none' | 'minute' | 'hour' | 'day'} groupBy
 * @param {'local' | 'utc'} zone
 */
export function bucketStart(ms, groupBy, zone = 'local') {
  if (groupBy === 'none') return 0;
  const d = new Date(ms);
  const utc = zone === 'utc';
  const parts = [utc ? d.getUTCFullYear() : d.getFullYear(), utc ? d.getUTCMonth() : d.getMonth(), utc ? d.getUTCDate() : d.getDate(), groupBy === 'day' ? 0 : utc ? d.getUTCHours() : d.getHours(), groupBy === 'minute' ? (utc ? d.getUTCMinutes() : d.getMinutes()) : 0];
  return utc ? Date.UTC(parts[0], parts[1], parts[2], parts[3], parts[4]) : new Date(parts[0], parts[1], parts[2], parts[3], parts[4]).getTime();
}

/** Heading text for a bucket. */
export function bucketLabel(start, groupBy, zone = 'local') {
  if (groupBy === 'none') return 'All entries';
  const d = new Date(start);
  const utc = zone === 'utc';
  const y = utc ? d.getUTCFullYear() : d.getFullYear();
  const mo = pad((utc ? d.getUTCMonth() : d.getMonth()) + 1);
  const da = pad(utc ? d.getUTCDate() : d.getDate());
  const hh = pad(utc ? d.getUTCHours() : d.getHours());
  const mi = pad(utc ? d.getUTCMinutes() : d.getMinutes());
  if (groupBy === 'day') return `${y}-${mo}-${da}`;
  if (groupBy === 'hour') return `${y}-${mo}-${da} ${hh}:00`;
  return `${y}-${mo}-${da} ${hh}:${mi}`;
}

/**
 * Filter, order and group timeline entries.
 * `minSeverity` keeps entries at least that severe. Entries without a severity are kept only when it is 'all'.
 * @param {import('../services/contracts.js').TimelineEntry[]} entries
 * @param {{ groupBy?: 'none' | 'minute' | 'hour' | 'day', order?: 'asc' | 'desc', minSeverity?: string, zone?: 'local' | 'utc' }} [config]
 * @returns {Array<{ start: number, label: string, items: import('../services/contracts.js').TimelineEntry[] }>}
 */
export function groupEntries(entries, { groupBy = 'none', order = 'asc', minSeverity = 'all', zone = 'local' } = {}) {
  const direction = order === 'desc' ? -1 : 1;
  const kept = (entries || []).filter(entry => {
    if (minSeverity === 'all') return true;
    return entry.severity !== null && severityRank(entry.severity) <= severityRank(minSeverity);
  });
  const sorted = [...kept].sort((a, b) => direction * (a.time - b.time) || String(a.id).localeCompare(String(b.id)));
  /** @type {Map<number, any>} */
  const buckets = new Map();
  for (const entry of sorted) {
    const start = bucketStart(entry.time, groupBy, zone);
    if (!buckets.has(start)) buckets.set(start, { start, label: bucketLabel(start, groupBy, zone), items: [] });
    buckets.get(start).items.push(entry);
  }
  return [...buckets.values()].sort((a, b) => direction * (a.start - b.start));
}
