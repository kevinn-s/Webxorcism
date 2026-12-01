import { describe, expect, it } from 'vitest';
import { at, dayBound, formatIso, formatTime, inRange } from '../../apps/forensics/core/time.js';

describe('+0700 time helpers', () => {
  it('parses a wall-clock string and formats it back in +0700 regardless of host zone', () => {
    const ms = at('2003-11-21 02:10:00');
    // 02:10 +0700 is 19:10 UTC the previous day.
    expect(new Date(ms).toISOString()).toBe('2003-11-20T19:10:00.000Z');
    expect(formatTime(ms)).toBe('21 Nov 2003 02:10:00');
    expect(formatIso(ms)).toBe('2003-11-21 02:10:00 +0700');
  });

  it('dayBound covers the whole local day inclusively', () => {
    const start = dayBound('2003-11-13');
    const end = dayBound('2003-11-21', { endOfDay: true });
    expect(formatIso(start!)).toBe('2003-11-13 00:00:00 +0700');
    expect(formatIso(end!)).toBe('2003-11-21 23:59:59 +0700');
    expect(inRange(at('2003-11-13 00:00:00'), start, end)).toBe(true);
    expect(inRange(at('2003-11-21 23:59:59'), start, end)).toBe(true);
    expect(inRange(at('2003-11-12 23:59:59'), start, end)).toBe(false);
    expect(inRange(at('2003-11-22 00:00:00'), start, end)).toBe(false);
  });

  it('rejects malformed date-input values', () => {
    expect(dayBound('')).toBeNull();
    expect(dayBound('2003-13-01')).toBeNull();
    expect(dayBound('not-a-date')).toBeNull();
  });
});
