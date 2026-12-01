import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { DEFAULT_RANGE, PRESETS, describeRange, normalizeRange, resolveRange, sameRange, validateCustomRange } from '../../apps/centaury-sentinel/core/time-range.js';
import { NO_VALUE, formatCount, formatTimestamp, parseLocalInputValue, toLocalInputValue, truncate } from '../../apps/centaury-sentinel/core/format.js';

const epoch = fc.integer({ min: 0, max: 4_000_000_000_000 });

describe('time ranges', () => {
  it('normalizeRange always returns a valid spec and is idempotent, whatever it is given', () => {
    fc.assert(
      fc.property(fc.anything(), (value) => {
        const once = normalizeRange(value);
        expect(normalizeRange(once)).toEqual(once);
        expect([...PRESETS.map((p) => p.id), 'custom']).toContain(once.preset);
        if (once.preset === 'custom') expect(once.earliest).toBeLessThan(once.latest as number);
      }),
    );
  });

  it('unknown presets and malformed custom ranges fall back to the default', () => {
    expect(normalizeRange({ preset: 'yesterday' })).toEqual(DEFAULT_RANGE);
    expect(normalizeRange({ preset: 'custom', earliest: 5, latest: 5 })).toEqual(DEFAULT_RANGE);
    expect(normalizeRange({ preset: 'custom', earliest: NaN, latest: 9 })).toEqual(DEFAULT_RANGE);
    expect(normalizeRange(null)).toEqual(DEFAULT_RANGE);
  });

  it('relative presets resolve to exactly their span, ending now', () => {
    fc.assert(
      fc.property(epoch, fc.constantFrom(...PRESETS), (now, preset) => {
        const range = resolveRange({ preset: preset.id }, now);
        expect(range.latest).toBe(now);
        if (preset.ms === null) expect(range.earliest).toBeNull();
        else expect(now - (range.earliest as number)).toBe(preset.ms);
      }),
    );
  });

  it('custom ranges resolve to themselves', () => {
    fc.assert(
      fc.property(epoch, fc.integer({ min: 1, max: 1_000_000 }), epoch, (earliest, span, now) => {
        const spec = { preset: 'custom', earliest, latest: earliest + span };
        expect(resolveRange(spec, now)).toEqual({ earliest, latest: earliest + span });
      }),
    );
  });

  it('validateCustomRange accepts exactly the finite, increasing pairs', () => {
    fc.assert(
      fc.property(fc.oneof(epoch, fc.constant(null), fc.constant(NaN)), fc.oneof(epoch, fc.constant(null), fc.constant(NaN)), (a, b) => {
        const result = validateCustomRange(a as number | null, b as number | null);
        const valid = typeof a === 'number' && Number.isFinite(a) && typeof b === 'number' && Number.isFinite(b) && a < b;
        expect(result.ok).toBe(valid);
        if (!result.ok) expect(result.message.length).toBeGreaterThan(0);
      }),
    );
  });

  it('sameRange is reflexive and symmetric; describeRange is never empty', () => {
    fc.assert(
      fc.property(fc.anything(), fc.anything(), (a, b) => {
        expect(sameRange(a, a)).toBe(true);
        expect(sameRange(a, b)).toBe(sameRange(b, a));
        expect(describeRange(a).length).toBeGreaterThan(0);
      }),
    );
  });
});

describe('formatting', () => {
  it('unknown numbers show the no-value mark, but a real zero shows 0', () => {
    expect(formatCount(null)).toBe(NO_VALUE);
    expect(formatCount(undefined)).toBe(NO_VALUE);
    expect(formatCount(NaN)).toBe(NO_VALUE);
    expect(formatCount(0)).toBe('0');
    expect(formatCount(1234567)).toBe('1,234,567');
  });

  it('UTC timestamps have a fixed shape and invalid input becomes the no-value mark', () => {
    expect(formatTimestamp(Date.UTC(2026, 10, 18, 9, 5, 7, 42), 'utc')).toBe('2026-11-18 09:05:07.042');
    expect(formatTimestamp(NaN)).toBe(NO_VALUE);
    expect(formatTimestamp(null)).toBe(NO_VALUE);
    fc.assert(
      fc.property(epoch, (ms) => {
        expect(formatTimestamp(ms, 'utc')).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}$/);
      }),
    );
  });

  it('datetime-local values round-trip at minute precision (summer noon avoids DST edges)', () => {
    const ms = new Date(2026, 6, 15, 12, 30).getTime();
    expect(parseLocalInputValue(toLocalInputValue(ms))).toBe(ms);
    expect(parseLocalInputValue('')).toBeNull();
    expect(parseLocalInputValue('not a date')).toBeNull();
    expect(parseLocalInputValue('2026-13-45T99:99')).toBeNull();
  });

  it('truncate never exceeds its limit', () => {
    fc.assert(
      fc.property(fc.string(), fc.integer({ min: 2, max: 400 }), (text, max) => {
        expect(truncate(text, max).length).toBeLessThanOrEqual(max);
      }),
    );
  });
});
