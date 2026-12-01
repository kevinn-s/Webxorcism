import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { ipCounts, parseLine, parseLog, parseTimestamp, statusCodes } from '../../apps/log-viewer/core/parse.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** Build a valid combined-format line and the parts that went into it. */
const logLineArb = fc
  .record({
    ip: fc.tuple(fc.integer({ min: 0, max: 255 }), fc.integer({ min: 0, max: 255 }), fc.integer({ min: 0, max: 255 }), fc.integer({ min: 0, max: 255 })).map(parts => parts.join('.')),
    hh: fc.integer({ min: 0, max: 23 }),
    mm: fc.integer({ min: 0, max: 59 }),
    ss: fc.integer({ min: 0, max: 59 }),
    monthIndex: fc.integer({ min: 0, max: 11 }),
    day: fc.integer({ min: 1, max: 28 }),
    method: fc.constantFrom('GET', 'POST', 'HEAD', 'PUT', 'DELETE'),
    path: fc.string({ minLength: 1 }).filter(s => !/["\s]/.test(s)),
    status: fc.integer({ min: 100, max: 599 }),
    bytes: fc.oneof(fc.constant<number | '-'>('-'), fc.integer({ min: 0, max: 5_000_000 })),
    ua: fc.string().filter(s => !s.includes('"'))
  })
  .map(parts => {
    const stamp = `${pad(parts.day)}/${MONTHS[parts.monthIndex]}/2003:${pad(parts.hh)}:${pad(parts.mm)}:${pad(parts.ss)} +0700`;
    const request = `${parts.method} ${parts.path} HTTP/1.1`;
    const line = `${parts.ip} - - [${stamp}] "${request}" ${parts.status} ${parts.bytes} "-" "${parts.ua}"`;
    return { line, parts };
  });

describe('parseTimestamp', () => {
  it('reads every month and computes seconds since midnight', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 11 }), fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 }), fc.integer({ min: 0, max: 59 }), (mi, hh, mm, ss) => {
        const stamp = `21/${MONTHS[mi]}/2003:${pad(hh)}:${pad(mm)}:${pad(ss)} +0700`;
        const parsed: any = parseTimestamp(stamp);
        expect(parsed).not.toBeNull();
        expect(parsed.seconds).toBe(hh * 3600 + mm * 60 + ss);
        expect(parsed.month).toBe(mi);
        expect(parsed.offset).toBe('+0700');
      })
    );
  });

  it('returns null for a malformed stamp', () => {
    expect(parseTimestamp('not a time')).toBeNull();
    expect(parseTimestamp('21/Xyz/2003:02:00:00 +0700')).toBeNull();
  });
});

describe('parseLine', () => {
  it('round-trips the fields of any valid combined-format line', () => {
    fc.assert(
      fc.property(logLineArb, ({ line, parts }) => {
        const row: any = parseLine(line, 7);
        expect(row).not.toBeNull();
        expect(row.line).toBe(7);
        expect(row.ip).toBe(parts.ip);
        expect(row.method).toBe(parts.method);
        expect(row.path).toBe(parts.path);
        expect(row.status).toBe(parts.status);
        expect(row.bytes).toBe(parts.bytes === '-' ? 0 : parts.bytes);
        expect(row.userAgent).toBe(parts.ua);
        expect(row.raw).toBe(line);
      })
    );
  });

  it('skips blank lines and non-matching lines', () => {
    expect(parseLine('', 1)).toBeNull();
    expect(parseLine('   ', 1)).toBeNull();
    expect(parseLine('this is not a log line', 1)).toBeNull();
  });
});

describe('parseLog', () => {
  it('keeps physical line numbers even when some lines are skipped', () => {
    const text = ['# comment', '10.0.0.1 - - [21/Nov/2003:02:00:00 +0700] "GET / HTTP/1.1" 200 10 "-" "ua"', '', '10.0.0.2 - - [21/Nov/2003:02:00:01 +0700] "GET /x HTTP/1.1" 404 5 "-" "ua"'].join('\n');
    const rows: any[] = parseLog(text);
    expect(rows.map(r => r.line)).toEqual([2, 4]);
  });
});

describe('ipCounts and statusCodes', () => {
  it('counts per IP and sorts busiest first', () => {
    fc.assert(
      fc.property(fc.array(logLineArb, { minLength: 1, maxLength: 60 }), lines => {
        const rows: any[] = lines.map((l, i) => parseLine(l.line, i + 1)).filter(Boolean);
        const counts: any[] = ipCounts(rows);
        const total = counts.reduce((sum, c) => sum + c.count, 0);
        expect(total).toBe(rows.length);
        for (let i = 1; i < counts.length; i++) expect(counts[i - 1].count).toBeGreaterThanOrEqual(counts[i].count);
      })
    );
  });

  it('returns distinct status codes in ascending order', () => {
    const rows = [
      { status: 404 },
      { status: 200 },
      { status: 404 },
      { status: 302 }
    ];
    expect(statusCodes(rows as never)).toEqual([200, 302, 404]);
  });
});
