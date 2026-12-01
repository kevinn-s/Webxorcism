/**
 * Time helpers. Every timestamp in the evidence image is +0700 (game-plot.md "Timeline anchor"), and the
 * viewer always displays +0700 whatever the player's browser timezone is. Times are held as epoch milliseconds.
 */

export const OFFSET_MINUTES = 7 * 60;
const OFFSET_MS = OFFSET_MINUTES * 60_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n, w = 2) => String(n).padStart(w, '0');

/** '2003-11-21 02:10:00' (+0700 wall clock) to epoch ms. Seconds are optional. */
export function at(wall) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(wall);
  if (!m) throw new Error(`Bad +0700 time: ${wall}`);
  const [, y, mo, d, hh, mm, ss = '0'] = m;
  return Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mm), Number(ss)) - OFFSET_MS;
}

/** Wall-clock parts in +0700. */
function parts(ms) {
  const d = new Date(ms + OFFSET_MS);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(), hh: d.getUTCHours(), mm: d.getUTCMinutes(), ss: d.getUTCSeconds() };
}

/** '21 Nov 2003 02:10:00' */
export function formatTime(ms) {
  if (ms === null || ms === undefined) return '';
  const p = parts(ms);
  return `${pad(p.d)} ${MONTHS[p.mo]} ${p.y} ${pad(p.hh)}:${pad(p.mm)}:${pad(p.ss)}`;
}

/** '2003-11-21 02:10:00 +0700', used in the manifest and the custody log. */
export function formatIso(ms) {
  const p = parts(ms);
  return `${p.y}-${pad(p.mo + 1)}-${pad(p.d)} ${pad(p.hh)}:${pad(p.mm)}:${pad(p.ss)} +0700`;
}

/** EXIF style '2003:11:19 10:42:07'. */
export function formatExif(ms) {
  const p = parts(ms);
  return `${p.y}:${pad(p.mo + 1)}:${pad(p.d)} ${pad(p.hh)}:${pad(p.mm)}:${pad(p.ss)}`;
}

/**
 * A date-input value ('2003-11-13') to the start of that day in +0700, or null when empty or invalid.
 * `endOfDay` gives the last millisecond of that day instead, so a range is inclusive of its end date.
 */
export function dayBound(value, { endOfDay = false } = {}) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, mo, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  const start = Date.UTC(y, mo - 1, d) - OFFSET_MS;
  return endOfDay ? start + 86_400_000 - 1 : start;
}

/** Whether `ms` falls inside an inclusive range. A null bound is open. */
export function inRange(ms, from, to) {
  if (from !== null && ms < from) return false;
  if (to !== null && ms > to) return false;
  return true;
}
