/**
 * Story time. Every timestamp is +0700 (game-plot.md "Timeline anchor"); times are epoch milliseconds.
 * The story file is the only place wall-clock strings are turned into epoch values.
 */
export const OFFSET_MINUTES = 7 * 60;
const OFFSET_MS = OFFSET_MINUTES * 60_000;
const pad = (n, w = 2) => String(n).padStart(w, '0');

/** '2003-11-21 02:10:00' (+0700 wall clock) to epoch ms. Seconds are optional. */
export function at(wall) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(wall);
  if (!m) throw new Error(`Bad +0700 time: ${wall}`);
  const [, y, mo, d, hh, mm, ss = '0'] = m;
  return Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mm), Number(ss)) - OFFSET_MS;
}

/** '2003-11-21 02:10:00 +0700' */
export function formatIso(ms) {
  const d = new Date(ms + OFFSET_MS);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} +0700`;
}
