/**
 * Time ranges. A range *spec* is what the user picks and what is persisted:
 *   { preset: '-24h' }                                  relative, resolved when a search runs
 *   { preset: 'all' }                                   no lower bound
 *   { preset: 'custom', earliest: ms, latest: ms }      absolute
 * A *resolved* range is `{ earliest: ms | null, latest: ms }`.
 */
import { formatTimestampShort } from './format.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const PRESETS = Object.freeze([
  { id: '-15m', label: 'Last 15 minutes', ms: 15 * MINUTE },
  { id: '-60m', label: 'Last 60 minutes', ms: 60 * MINUTE },
  { id: '-4h', label: 'Last 4 hours', ms: 4 * HOUR },
  { id: '-24h', label: 'Last 24 hours', ms: DAY },
  { id: '-7d', label: 'Last 7 days', ms: 7 * DAY },
  { id: '-30d', label: 'Last 30 days', ms: 30 * DAY },
  { id: 'all', label: 'All time', ms: null }
]);

export const DEFAULT_RANGE = Object.freeze({ preset: '-24h' });

/** @param {unknown} value */
function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Turn anything (for example a value read from storage) into a valid spec.
 * Unknown presets and malformed custom ranges fall back to the default.
 * @param {any} value
 */
export function normalizeRange(value) {
  if (!value || typeof value !== 'object') return { ...DEFAULT_RANGE };
  if (value.preset === 'custom') {
    return isFiniteNumber(value.earliest) && isFiniteNumber(value.latest) && value.earliest < value.latest
      ? { preset: 'custom', earliest: value.earliest, latest: value.latest }
      : { ...DEFAULT_RANGE };
  }
  return PRESETS.some(p => p.id === value.preset) ? { preset: value.preset } : { ...DEFAULT_RANGE };
}

/**
 * @param {any} spec
 * @param {number} [now]
 * @returns {{ earliest: number | null, latest: number }}
 */
export function resolveRange(spec, now = Date.now()) {
  const range = normalizeRange(spec);
  if (range.preset === 'custom') return { earliest: range.earliest, latest: range.latest };
  const preset = PRESETS.find(p => p.id === range.preset);
  return { earliest: preset && preset.ms !== null ? now - preset.ms : null, latest: now };
}

/** Human label for the spec, used in selects, history rows and the status bar. */
export function describeRange(spec, zone = 'local') {
  const range = normalizeRange(spec);
  if (range.preset === 'custom') return `${formatTimestampShort(range.earliest, zone)} to ${formatTimestampShort(range.latest, zone)}`;
  return PRESETS.find(p => p.id === range.preset)?.label ?? PRESETS[3].label;
}

/**
 * Validate a custom range typed into the dialog.
 * @param {number | null} earliest
 * @param {number | null} latest
 * @returns {{ ok: true, spec: { preset: 'custom', earliest: number, latest: number } } | { ok: false, field: 'earliest' | 'latest', message: string }}
 */
export function validateCustomRange(earliest, latest) {
  if (!isFiniteNumber(earliest)) return { ok: false, field: 'earliest', message: 'Enter a valid earliest date and time.' };
  if (!isFiniteNumber(latest)) return { ok: false, field: 'latest', message: 'Enter a valid latest date and time.' };
  if (earliest >= latest) return { ok: false, field: 'latest', message: 'Latest must be after earliest.' };
  return { ok: true, spec: { preset: 'custom', earliest, latest } };
}

/** Structural equality of two specs. */
export function sameRange(a, b) {
  const x = normalizeRange(a);
  const y = normalizeRange(b);
  return x.preset === y.preset && (x.preset !== 'custom' || (x.earliest === y.earliest && x.latest === y.latest));
}
