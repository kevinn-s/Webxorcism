/**
 * Time helpers. Every event timestamp is +0700 (game-plot.md "Timeline anchor"), and the viewer always
 * displays +0700 whatever the player's browser timezone is. Times are held as epoch milliseconds.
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

/** '21 Nov 2003 02:10:35' — the combined Date & Time column. */
export function formatTime(ms) {
  if (ms === null || ms === undefined) return '';
  const p = parts(ms);
  return `${pad(p.d)} ${MONTHS[p.mo]} ${p.y} ${pad(p.hh)}:${pad(p.mm)}:${pad(p.ss)}`;
}

/** '21 Nov 2003' — the classic separate Date field in the detail view. */
export function formatDate(ms) {
  if (ms === null || ms === undefined) return '';
  const p = parts(ms);
  return `${pad(p.d)} ${MONTHS[p.mo]} ${p.y}`;
}

/** '02:10:35' — the classic separate Time field in the detail view. */
export function formatClock(ms) {
  if (ms === null || ms === undefined) return '';
  const p = parts(ms);
  return `${pad(p.hh)}:${pad(p.mm)}:${pad(p.ss)}`;
}

/** '2003-11-21 02:10:00 +0700' — a sortable/loggable form. */
export function formatIso(ms) {
  const p = parts(ms);
  return `${p.y}-${pad(p.mo + 1)}-${pad(p.d)} ${pad(p.hh)}:${pad(p.mm)}:${pad(p.ss)} +0700`;
}
