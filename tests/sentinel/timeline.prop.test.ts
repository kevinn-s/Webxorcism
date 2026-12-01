import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { bucketStart, groupEntries } from '../../apps/centaury-sentinel/core/timeline.js';
import { SEVERITIES, compareSeverity, severityRank } from '../../apps/centaury-sentinel/core/severity.js';

const severity = fc.constantFrom(...SEVERITIES, null);
const entries = fc.array(
  fc.record({
    id: fc.uuid(),
    time: fc.integer({ min: 0, max: 4_000_000_000_000 }),
    kind: fc.constantFrom('event', 'alert', 'note'),
    severity,
    title: fc.string(),
    detail: fc.string(),
    source: fc.string(),
  }),
  { maxLength: 40 },
);
const grouping = fc.constantFrom('none', 'minute', 'hour', 'day');
const zone = fc.constantFrom('local', 'utc');

describe('timeline grouping', () => {
  it('every kept entry appears exactly once, in some group', () => {
    fc.assert(
      fc.property(entries, grouping, fc.constantFrom('asc', 'desc'), zone, (list, groupBy, order, z) => {
        const groups = groupEntries(list as never, { groupBy, order, zone: z } as never);
        const ids = groups.flatMap((g) => g.items.map((i) => i.id)).sort();
        expect(ids).toEqual(list.map((e) => e.id).sort());
      }),
    );
  });

  it('entries are ordered by time within and across groups, in the requested direction', () => {
    fc.assert(
      fc.property(entries, grouping, fc.constantFrom('asc', 'desc'), (list, groupBy, order) => {
        const flat = groupEntries(list as never, { groupBy, order, zone: 'utc' } as never).flatMap((g) => g.items.map((i) => i.time));
        for (let i = 1; i < flat.length; i++) expect(order === 'asc' ? flat[i]! >= flat[i - 1]! : flat[i]! <= flat[i - 1]!).toBe(true);
      }),
    );
  });

  it('each entry sits in the bucket that contains its time (UTC)', () => {
    fc.assert(
      fc.property(entries, fc.constantFrom('minute', 'hour', 'day'), (list, groupBy) => {
        for (const group of groupEntries(list as never, { groupBy, zone: 'utc' } as never)) {
          for (const item of group.items) {
            expect(bucketStart(item.time, groupBy as never, 'utc')).toBe(group.start);
            expect(group.start).toBeLessThanOrEqual(item.time);
          }
        }
      }),
    );
  });

  it('UTC bucket sizes are exact', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 4_000_000_000_000 }), (ms) => {
        expect(ms - bucketStart(ms, 'minute', 'utc')).toBeLessThan(60_000);
        expect(ms - bucketStart(ms, 'hour', 'utc')).toBeLessThan(3_600_000);
        expect(ms - bucketStart(ms, 'day', 'utc')).toBeLessThan(86_400_000);
        expect(bucketStart(bucketStart(ms, 'hour', 'utc'), 'hour', 'utc')).toBe(bucketStart(ms, 'hour', 'utc'));
      }),
    );
  });

  it('severity filter keeps only entries at least that severe, and drops unrated ones', () => {
    fc.assert(
      fc.property(entries, fc.constantFrom(...SEVERITIES), (list, min) => {
        const kept = groupEntries(list as never, { minSeverity: min } as never).flatMap((g) => g.items);
        for (const e of kept) {
          expect(e.severity).not.toBeNull();
          expect(severityRank(e.severity)).toBeLessThanOrEqual(severityRank(min));
        }
        const expected = list.filter((e) => e.severity !== null && severityRank(e.severity) <= severityRank(min)).length;
        expect(kept.length).toBe(expected);
      }),
    );
  });

  it('grouping "none" yields one group, or none for no entries', () => {
    fc.assert(
      fc.property(entries, (list) => {
        const groups = groupEntries(list as never, { groupBy: 'none' } as never);
        expect(groups.length).toBe(list.length ? 1 : 0);
      }),
    );
  });
});

describe('severity', () => {
  it('compareSeverity orders critical before info and is a total order on known values', () => {
    expect(compareSeverity('critical', 'info')).toBeLessThan(0);
    fc.assert(
      fc.property(fc.constantFrom(...SEVERITIES), fc.constantFrom(...SEVERITIES), (a, b) => {
        expect(compareSeverity(a, b) + compareSeverity(b, a)).toBe(0);
      }),
    );
  });
});
