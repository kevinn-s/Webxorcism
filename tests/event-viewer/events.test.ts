import { describe, expect, it } from 'vitest';
import { EVENTS, STORY, TIMELINE_SLOTS } from '../../apps/event-viewer/data/events.js';
import { CHANNELS, LEVELS, channelCounts } from '../../apps/event-viewer/core/event-model.js';

/**
 * These guard the placeholder data contract only. The real Stage 2 logs are deferred (design.md rule 6); when
 * they arrive they must keep the same EventRecord shape and the 6-slot timeline these assert.
 */
describe('placeholder events', () => {
  it('ships one minimal event per channel', () => {
    expect(channelCounts(EVENTS)).toEqual({ Application: 1, Security: 1, System: 1 });
  });

  it('every event has the required EventRecord fields with valid enums and unique ids', () => {
    const ids = new Set<string>();
    for (const e of EVENTS as any[]) {
      expect(typeof e.id).toBe('string');
      ids.add(e.id);
      expect(CHANNELS).toContain(e.channel);
      expect(LEVELS).toContain(e.level);
      expect(typeof e.eventId).toBe('number');
      expect(typeof e.time).toBe('number');
      expect(typeof e.source).toBe('string');
      expect(typeof e.user).toBe('string');
      expect(typeof e.description).toBe('string');
    }
    expect(ids.size).toBe(EVENTS.length);
  });

  it('includes a process-creation event carrying Process Name / Parent Process / Command Line metadata', () => {
    const proc = (EVENTS as any[]).find(e => e.data && e.data['Command Line']);
    expect(proc).toBeTruthy();
    expect(proc.data).toHaveProperty('Process Name');
    expect(proc.data).toHaveProperty('Parent Process');
  });

  it('exposes the breach window seam for the shared story file', () => {
    expect(STORY.timezone).toBe('+0700');
    expect(STORY.attackWindowStart).toBeLessThan(STORY.attackWindowEnd);
  });
});

describe('timeline slots', () => {
  it('defaults to 6 configurable slots with unique ids and labels', () => {
    expect(TIMELINE_SLOTS.length).toBe(6);
    const ids = new Set(TIMELINE_SLOTS.map((s: any) => s.id));
    expect(ids.size).toBe(6);
    for (const slot of TIMELINE_SLOTS as any[]) {
      expect(typeof slot.id).toBe('string');
      expect(typeof slot.label).toBe('string');
    }
  });

  it('names the five plot phases plus an Execution slot', () => {
    const labels = (TIMELINE_SLOTS as any[]).map(s => s.label);
    expect(labels).toEqual(['Initial Access', 'Execution', 'Persistence', 'Account Creation', 'Defense Evasion', 'Wiper / Shutdown']);
  });

  it('ships no validation predicates yet (deferred to the story file)', () => {
    for (const slot of TIMELINE_SLOTS as any[]) expect(slot.expectedEventIds).toBeUndefined();
  });
});
