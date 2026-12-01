/**
 * Pure Incident Timeline model. DOM-free so game progression logic can be tested without a browser.
 *
 * A TimelineSlot (defined in data) is a milestone the player assigns one event to:
 *
 *   {
 *     id: string,                   // stable slot id (e.g. 'initial-access')
 *     label: string,                // shown on the board (e.g. 'Initial Access')
 *     hint?: string,                // guidance text under the label
 *     expectedEventIds?: number[]   // optional: which Event IDs correctly fill this slot (story-defined later)
 *   }
 *
 * Pins are held as a Map<slotId, eventId>. An event can occupy at most one slot; pinning it elsewhere moves it.
 * Until a slot declares `expectedEventIds`, any pinned event counts as valid (UI-first; the story adds the
 * real predicates later), so `complete` tracks "every slot filled" today and tightens automatically then.
 */

/** A fresh, empty pin map. */
export function emptyPins() {
  return new Map();
}

/** Pin `eventId` into `slotId`, moving it out of any slot it already occupied (replace/move). Returns a new Map. */
export function pin(pins, slotId, eventId) {
  const next = new Map(pins);
  for (const [sid, eid] of next) if (eid === eventId) next.delete(sid);
  next.set(slotId, eventId);
  return next;
}

/** Remove whatever is pinned in `slotId`. Returns a new Map. */
export function unpin(pins, slotId) {
  const next = new Map(pins);
  next.delete(slotId);
  return next;
}

/** Whether the event pinned in a slot satisfies that slot (true for any pin when no predicate is set). */
export function slotIsValid(slot, eventId, eventsById) {
  if (!eventId) return false;
  const event = eventsById.get(eventId);
  if (!event) return false;
  if (!slot.expectedEventIds || slot.expectedEventIds.length === 0) return true;
  return slot.expectedEventIds.includes(event.eventId);
}

/**
 * Resolve the full timeline state for rendering and for the game-progression hook.
 * @param {Array<any>} slots
 * @param {Map<string,string>} pins
 * @param {Map<string,any>} eventsById
 */
export function timelineState(slots, pins, eventsById) {
  const resolved = slots.map(slot => {
    const pinnedEventId = pins.get(slot.id) ?? null;
    const event = pinnedEventId ? eventsById.get(pinnedEventId) ?? null : null;
    return {
      id: slot.id,
      label: slot.label,
      hint: slot.hint ?? '',
      expectedEventIds: slot.expectedEventIds ?? null,
      pinnedEventId,
      event,
      valid: slotIsValid(slot, pinnedEventId, eventsById)
    };
  });
  const filled = resolved.filter(s => s.pinnedEventId).length;
  const validCount = resolved.filter(s => s.valid).length;
  return { total: slots.length, filled, validCount, complete: slots.length > 0 && validCount === slots.length, slots: resolved };
}
