import { h, setChildren } from '../core/dom.js';
import { LEVEL_META } from '../core/event-model.js';
import { formatTime } from '../core/time.js';
import { emptyPins, pin as pinReducer, timelineState, unpin as unpinReducer } from '../core/timeline.js';
import { levelIcon } from './icon.js';

/**
 * Incident Timeline board (right pane), collapsible/dockable. Holds the pin state, renders the milestone slots,
 * and exposes the completion/validation hook (`getState` + `subscribe`) the game reads for progression.
 *
 * @param {{
 *   scope: import('../core/lifecycle.js').Scope,
 *   slots: Array<any>,
 *   getEventsById: () => Map<string, any>,
 *   getSelectedEvent: () => any | null,
 *   onRequestSelect: (eventId: string) => void,
 *   onChange: (state: ReturnType<typeof timelineState>) => void
 * }} config
 */
export function createTimelineBoard({ scope, slots, getEventsById, getSelectedEvent, onRequestSelect, onChange }) {
  let pins = emptyPins();
  let collapsed = false;
  /** @type {Set<(state:any)=>void>} */
  const subscribers = new Set();

  const title = h('span', { class: 'ev-tl-title', text: 'Incident Timeline' });
  const counter = h('span', { class: 'ev-tl-counter' });
  const collapseBtn = h('button', { type: 'button', class: 'ev-tl-collapse', title: 'Collapse the Incident Timeline', 'aria-label': 'Collapse the Incident Timeline', text: '\u25B8' });
  const header = h('div', { class: 'ev-tl-header' }, collapseBtn, title, counter);
  const list = h('div', { class: 'ev-tl-list' });
  const el = h('section', { class: 'ev-timeline', 'aria-label': 'Incident Timeline' }, header, list);

  function state() {
    return timelineState(slots, pins, getEventsById());
  }

  function emit() {
    const s = state();
    onChange?.(s);
    for (const fn of [...subscribers]) {
      try {
        fn(s);
      } catch (error) {
        console.error('Event Viewer timeline subscriber failed', error);
      }
    }
  }

  function chip(slot) {
    const event = slot.event;
    const meta = event ? LEVEL_META[event.level] ?? LEVEL_META.Information : null;
    const body = event
      ? h(
          'button',
          { type: 'button', class: 'ev-tl-chip', 'data-select': event.id, title: 'Show this event in the list' },
          h('span', { class: 'ev-tl-chip-icon', 'aria-hidden': 'true', innerHTML: levelIcon(meta.icon) }),
          h('span', { class: 'ev-tl-chip-text' }, h('span', { class: 'ev-tl-chip-id', text: `Event ${event.eventId}` }), h('span', { class: 'ev-tl-chip-sub', text: `${event.source} \u2022 ${formatTime(event.time)}` }))
        )
      : h('button', { type: 'button', class: 'ev-tl-drop', 'data-pin': slot.id, title: 'Pin the selected event here', text: '+ Pin selected event' });
    return body;
  }

  function render() {
    el.classList.toggle('is-collapsed', collapsed);
    collapseBtn.textContent = collapsed ? '\u25C2' : '\u25B8';
    collapseBtn.title = collapsed ? 'Expand the Incident Timeline' : 'Collapse the Incident Timeline';
    collapseBtn.setAttribute('aria-label', collapseBtn.title);
    const s = state();
    counter.textContent = `${s.filled} / ${s.total}`;
    counter.classList.toggle('is-complete', s.complete);
    if (collapsed) {
      list.replaceChildren();
      return;
    }
    const cards = s.slots.map((slot, index) =>
      h(
        'div',
        { class: `ev-tl-slot${slot.pinnedEventId ? ' is-filled' : ''}${slot.valid ? ' is-valid' : ''}`, 'data-slot': slot.id },
        h(
          'div',
          { class: 'ev-tl-slot-head' },
          h('span', { class: 'ev-tl-slot-num', text: String(index + 1) }),
          h('span', { class: 'ev-tl-slot-label', text: slot.label }),
          slot.valid ? h('span', { class: 'ev-tl-check', title: 'Slot filled', 'aria-label': 'Slot filled', text: '\u2713' }) : null,
          slot.pinnedEventId ? h('button', { type: 'button', class: 'ev-tl-unpin', 'data-unpin': slot.id, title: 'Unpin', 'aria-label': `Unpin ${slot.label}`, text: '\u00D7' }) : null
        ),
        slot.hint ? h('p', { class: 'ev-tl-slot-hint', text: slot.hint }) : null,
        chip(slot)
      )
    );
    setChildren(list, ...cards);
  }

  scope.on(collapseBtn, 'click', () => {
    collapsed = !collapsed;
    render();
  });

  scope.on(list, 'click', event => {
    const target = /** @type {HTMLElement} */ (event.target);
    const unpinBtn = target.closest('button[data-unpin]');
    if (unpinBtn) {
      pins = unpinReducer(pins, unpinBtn.dataset.unpin);
      render();
      emit();
      return;
    }
    const dropBtn = target.closest('button[data-pin]');
    if (dropBtn) {
      const selected = getSelectedEvent();
      if (!selected) {
        dropBtn.textContent = 'Select an event first';
        const id = setTimeout(() => {
          if (!scope.disposed) render();
        }, 1000);
        scope.add(() => clearTimeout(id));
        return;
      }
      pins = pinReducer(pins, dropBtn.dataset.pin, selected.id);
      render();
      emit();
      return;
    }
    const chipBtn = target.closest('button[data-select]');
    if (chipBtn) onRequestSelect(chipBtn.dataset.select);
  });

  render();

  return {
    el,
    /** Pin an event into a slot (used by the detail view's Pin menu). */
    pin(slotId, eventId) {
      pins = pinReducer(pins, slotId, eventId);
      render();
      emit();
    },
    unpin(slotId) {
      pins = unpinReducer(pins, slotId);
      render();
      emit();
    },
    /** The slot an event currently occupies, as a label, or null. */
    slotLabelForEvent(eventId) {
      for (const slot of slots) if (pins.get(slot.id) === eventId) return slot.label;
      return null;
    },
    isPinned(eventId) {
      for (const id of pins.values()) if (id === eventId) return true;
      return false;
    },
    slots,
    /** Re-resolve against the latest events (e.g. after the log is swapped). */
    refresh() {
      render();
    },
    /** Game-progression hook: the current completion/validation state. */
    getState() {
      return state();
    },
    subscribe(fn) {
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },
    setCollapsed(value) {
      collapsed = !!value;
      render();
    },
    toggleCollapsed() {
      collapsed = !collapsed;
      render();
    },
    get collapsed() {
      return collapsed;
    }
  };
}
