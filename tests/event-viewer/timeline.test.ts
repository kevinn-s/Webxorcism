import { describe, expect, it } from 'vitest';
import { emptyPins, pin, slotIsValid, timelineState, unpin } from '../../apps/event-viewer/core/timeline.js';

const SLOTS: any[] = [
  { id: 's1', label: 'Initial Access' },
  { id: 's2', label: 'Execution', expectedEventIds: [592] },
  { id: 's3', label: 'Persistence' }
];

const eventsById = new Map<string, any>([
  ['e1', { id: 'e1', eventId: 528 }],
  ['e2', { id: 'e2', eventId: 592 }],
  ['e3', { id: 'e3', eventId: 7045 }]
]);

describe('pin / unpin', () => {
  it('pins an event into a slot without mutating the input', () => {
    const start = emptyPins();
    const next = pin(start, 's1', 'e1');
    expect(start.size).toBe(0);
    expect(next.get('s1')).toBe('e1');
  });

  it('moves an event out of any slot it already occupied (an event fills at most one slot)', () => {
    let pins = pin(emptyPins(), 's1', 'e1');
    pins = pin(pins, 's2', 'e1'); // same event into a different slot
    expect(pins.has('s1')).toBe(false);
    expect(pins.get('s2')).toBe('e1');
  });

  it('replaces whatever occupied the target slot', () => {
    let pins = pin(emptyPins(), 's1', 'e1');
    pins = pin(pins, 's1', 'e2');
    expect(pins.get('s1')).toBe('e2');
  });

  it('unpins a slot', () => {
    let pins = pin(emptyPins(), 's1', 'e1');
    pins = unpin(pins, 's1');
    expect(pins.has('s1')).toBe(false);
  });
});

describe('slotIsValid', () => {
  it('is false for an empty or unknown pin', () => {
    expect(slotIsValid(SLOTS[0], null, eventsById)).toBe(false);
    expect(slotIsValid(SLOTS[0], 'nope', eventsById)).toBe(false);
  });

  it('accepts any event when the slot has no expectedEventIds (UI-first default)', () => {
    expect(slotIsValid(SLOTS[0], 'e3', eventsById)).toBe(true);
  });

  it('enforces expectedEventIds when the slot declares them', () => {
    expect(slotIsValid(SLOTS[1], 'e2', eventsById)).toBe(true); // 592 matches
    expect(slotIsValid(SLOTS[1], 'e1', eventsById)).toBe(false); // 528 does not
  });
});

describe('timelineState', () => {
  it('reports filled, valid and completion', () => {
    let pins = emptyPins();
    let state = timelineState(SLOTS, pins, eventsById);
    expect(state).toMatchObject({ total: 3, filled: 0, validCount: 0, complete: false });

    pins = pin(pins, 's1', 'e1');
    pins = pin(pins, 's2', 'e1'); // moves e1 to s2 — but s2 expects 592, so invalid
    state = timelineState(SLOTS, pins, eventsById);
    expect(state.filled).toBe(1);
    expect(state.slots.find(s => s.id === 's2')!.valid).toBe(false);

    pins = pin(pins, 's2', 'e2'); // 592 into s2 — valid
    pins = pin(pins, 's1', 'e1');
    pins = pin(pins, 's3', 'e3');
    state = timelineState(SLOTS, pins, eventsById);
    expect(state.filled).toBe(3);
    expect(state.validCount).toBe(3);
    expect(state.complete).toBe(true);
  });

  it('resolves the pinned event object for rendering', () => {
    const pins = pin(emptyPins(), 's1', 'e2');
    const state = timelineState(SLOTS, pins, eventsById);
    expect(state.slots.find(s => s.id === 's1')!.event.eventId).toBe(592);
  });
});
