/**
 * Parse Apache "combined" access-log lines. The Log Viewer reads `access.log` and nothing else (game-plot.md,
 * step 7 tool rule), so this is the only ingestion path: text in, structured rows out. No decoding of payloads.
 *
 * Combined format:
 *   127.0.0.1 - - [21/Nov/2003:02:13:07 +0700] "GET /path HTTP/1.1" 200 3412 "referer" "user-agent"
 * A size of `-` means zero bytes sent (common on 302/304). Lines that do not match are skipped.
 */

const MONTHS = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };

// IP, identd, user, [time], "request", status, size, "referer", "user-agent"
const LINE = /^(\S+) \S+ \S+ \[([^\]]+)\] "([^"]*)" (\d{3}) (\d+|-)(?: "([^"]*)" "([^"]*)")?\s*$/;
const STAMP = /^(\d{2})\/([A-Za-z]{3})\/(\d{4}):(\d{2}):(\d{2}):(\d{2}) ([+-]\d{4})$/;

/**
 * Parse one timestamp like `21/Nov/2003:02:13:07 +0700` into its parts.
 * `seconds` is seconds since midnight in the log's own timezone, which is enough to sort within one day
 * (the whole file is one day in one zone, game-plot.md "Timeline anchor").
 * @returns {{ clock: string, seconds: number, offset: string, day: number, month: number, year: number } | null}
 */
export function parseTimestamp(stamp) {
  const m = STAMP.exec(stamp);
  if (!m) return null;
  const [, day, mon, year, hh, mm, ss, offset] = m;
  if (!(mon in MONTHS)) return null;
  const seconds = Number(hh) * 3600 + Number(mm) * 60 + Number(ss);
  return { clock: `${hh}:${mm}:${ss}`, seconds, offset, day: Number(day), month: MONTHS[mon], year: Number(year) };
}

/**
 * Parse one log line into a row, or null when it is blank or does not match the combined format.
 * @param {string} line
 * @param {number} lineNumber 1-based line number, used as a stable id
 */
export function parseLine(line, lineNumber) {
  const trimmed = line.trim();
  if (!trimmed) return null;
  const m = LINE.exec(trimmed);
  if (!m) return null;
  const [, ip, stamp, request, status, size, referer = '-', userAgent = '-'] = m;
  const time = parseTimestamp(stamp);
  // "GET /path HTTP/1.1" -> method and path. Malformed requests keep the whole string as the path.
  const requestMatch = /^(\S+) (\S+) (\S+)$/.exec(request);
  const method = requestMatch ? requestMatch[1] : request || '-';
  const path = requestMatch ? requestMatch[2] : request || '-';
  return {
    line: lineNumber,
    ip,
    timestamp: stamp,
    clock: time?.clock ?? stamp,
    seconds: time?.seconds ?? 0,
    method,
    path,
    status: Number(status),
    bytes: size === '-' ? 0 : Number(size),
    referer,
    userAgent,
    raw: trimmed
  };
}

/**
 * Parse a whole access-log file. Line numbers count every physical line (including skipped ones) so they
 * match what a text editor or `grep -n` would report.
 * @param {string} text
 * @returns {Array<ReturnType<typeof parseLine>>}
 */
export function parseLog(text) {
  const rows = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const row = parseLine(lines[i], i + 1);
    if (row) rows.push(row);
  }
  return rows;
}

/** Group rows by IP and count them, sorted by request count (busiest first), ties broken by IP for stability. */
export function ipCounts(rows) {
  const counts = new Map();
  for (const row of rows) counts.set(row.ip, (counts.get(row.ip) ?? 0) + 1);
  return [...counts.entries()]
    .map(([ip, count]) => ({ ip, count }))
    .sort((a, b) => b.count - a.count || a.ip.localeCompare(b.ip));
}

/** The distinct status codes present, numerically sorted. */
export function statusCodes(rows) {
  return [...new Set(rows.map(r => r.status))].sort((a, b) => a - b);
}
