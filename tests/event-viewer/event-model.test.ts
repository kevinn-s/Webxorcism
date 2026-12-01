import { describe, expect, it } from 'vitest';
import { CHANNELS, LEVELS, LEVEL_META, channelCounts, filterEvents, searchableText } from '../../apps/event-viewer/core/event-model.js';

const EVENTS: any[] = [
  { id: 'a', channel: 'Application', level: 'Warning', eventId: 1000, time: 3, source: 'Userenv', user: 'SYSTEM', description: 'disk warning' },
  { id: 'b', channel: 'Security', level: 'Audit Success', eventId: 592, time: 2, source: 'Security', user: 'SYSTEM', description: 'process created', data: { 'Command Line': 'wdog.exe -install' } },
  { id: 'c', channel: 'Security', level: 'Audit Failure', eventId: 529, time: 1, source: 'Security', user: 'SERASOFT\\admin', description: 'logon failed' },
  { id: 'd', channel: 'System', level: 'Error', eventId: 6008, time: 4, source: 'EventLog', user: 'N/A', description: 'unexpected shutdown' }
];

describe('schema constants', () => {
  it('exposes the three channels and five levels with display metadata', () => {
    expect(CHANNELS).toEqual(['Application', 'Security', 'System']);
    expect(LEVELS).toEqual(['Information', 'Warning', 'Error', 'Audit Success', 'Audit Failure']);
    const meta = LEVEL_META as Record<string, { icon: string; short: string; audit: boolean }>;
    for (const level of LEVELS) expect(meta[level]).toMatchObject({ icon: expect.any(String), short: expect.any(String) });
    expect(meta['Audit Success']!.audit).toBe(true);
    expect(meta.Information!.audit).toBe(false);
  });
});

describe('channelCounts', () => {
  it('counts events per channel', () => {
    expect(channelCounts(EVENTS)).toEqual({ Application: 1, Security: 2, System: 1 });
  });
});

describe('filterEvents', () => {
  it('filters to one channel at a time', () => {
    expect(filterEvents(EVENTS, { channel: 'Security' }).map(e => e.id)).toEqual(['b', 'c']);
  });

  it('matches an exact Event ID (within the channel)', () => {
    expect(filterEvents(EVENTS, { channel: 'Security', eventId: 592 }).map(e => e.id)).toEqual(['b']);
    expect(filterEvents(EVENTS, { channel: 'Security', eventId: '529' }).map(e => e.id)).toEqual(['c']);
    expect(filterEvents(EVENTS, { channel: 'Security', eventId: 9999 })).toEqual([]);
  });

  it('treats an empty Event ID as no filter', () => {
    expect(filterEvents(EVENTS, { channel: 'Security', eventId: '' }).length).toBe(2);
  });

  it('filters by level, with All meaning no level filter', () => {
    expect(filterEvents(EVENTS, { channel: 'Security', level: 'Audit Failure' }).map(e => e.id)).toEqual(['c']);
    expect(filterEvents(EVENTS, { channel: 'Security', level: 'All' }).length).toBe(2);
  });

  it('searches source, user, description and metadata values (case-insensitive)', () => {
    expect(filterEvents(EVENTS, { channel: 'Security', search: 'wdog.exe' }).map(e => e.id)).toEqual(['b']); // command line
    expect(filterEvents(EVENTS, { channel: 'Security', search: 'ADMIN' }).map(e => e.id)).toEqual(['c']); // user
    expect(filterEvents(EVENTS, { channel: 'System', search: 'shutdown' }).map(e => e.id)).toEqual(['d']); // description
  });

  it('combines channel + id + level + search', () => {
    expect(filterEvents(EVENTS, { channel: 'Security', eventId: 592, level: 'Audit Success', search: 'process' }).map(e => e.id)).toEqual(['b']);
    expect(filterEvents(EVENTS, { channel: 'Security', eventId: 592, level: 'Audit Failure' })).toEqual([]);
  });
});

describe('searchableText', () => {
  it('includes metadata keys and values', () => {
    expect(searchableText(EVENTS[1])).toContain('command line wdog.exe -install');
  });
});
