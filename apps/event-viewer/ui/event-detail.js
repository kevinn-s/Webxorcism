import { h, setChildren } from '../core/dom.js';
import { formatDate, formatClock } from '../core/time.js';
import { LEVEL_META } from '../core/event-model.js';
import { levelIcon } from './icon.js';

/**
 * Event properties / detail view (center-bottom pane). Shows the classic header fields, the full unwrapped
 * description, and the structured metadata (Process Name, Parent Process, Command Line, ...) when present.
 * Carries the "Pin to Timeline" action; the window owns the timeline and opens the slot chooser.
 *
 * @param {{
 *   scope: import('../core/lifecycle.js').Scope,
 *   onPin: (event: any, x: number, y: number) => void,
 *   pinnedSlotLabel: (eventId: string) => string | null
 * }} config
 */
export function createEventDetail({ scope, onPin, pinnedSlotLabel }) {
  let current = null;

  const panel = h('div', { class: 'ev-detail-panel' });
  const el = h('div', { class: 'ev-detail' }, panel);

  function field(label, value) {
    return [h('span', { class: 'ev-detail-key', text: label }), h('span', { class: 'ev-detail-val', text: value || '\u2014' })];
  }

  function render() {
    if (!current) {
      setChildren(panel, h('p', { class: 'ev-detail-empty', text: 'Select an event to see its description and properties.' }));
      return;
    }
    const event = current;
    const meta = LEVEL_META[event.level] ?? LEVEL_META.Information;
    const pinnedLabel = pinnedSlotLabel(event.id);

    const header = h(
      'div',
      { class: 'ev-detail-header' },
      h('span', { class: 'ev-detail-icon', 'aria-hidden': 'true', innerHTML: levelIcon(meta.icon, 20) }),
      h('span', { class: 'ev-detail-title', text: `Event ID ${event.eventId} \u2014 ${event.source}` })
    );

    const grid = h(
      'div',
      { class: 'ev-detail-grid' },
      ...field('Date', formatDate(event.time)),
      ...field('Time', formatClock(event.time)),
      ...field('Type', meta.short),
      ...field('User', event.user),
      ...field('Computer', event.computer),
      ...field('Source', event.source),
      ...field('Category', event.category),
      ...field('Event ID', String(event.eventId))
    );

    const blocks = [
      h('div', { class: 'ev-detail-section' }, h('span', { class: 'ev-detail-label', text: 'Description' }), h('div', { class: 'ev-detail-desc sunken', text: event.description }))
    ];

    if (event.data && Object.keys(event.data).length) {
      const dataGrid = h('div', { class: 'ev-detail-data-grid' });
      for (const [key, value] of Object.entries(event.data)) {
        dataGrid.append(h('span', { class: 'ev-detail-data-key', text: key }), h('span', { class: 'ev-detail-data-val', text: value }));
      }
      blocks.push(h('div', { class: 'ev-detail-section' }, h('span', { class: 'ev-detail-label', text: 'Data / metadata' }), h('div', { class: 'ev-detail-data sunken' }, dataGrid)));
    }

    const pinButton = h('button', { type: 'button', class: 'win-button ev-pin-btn' }, h('span', { 'aria-hidden': 'true', text: '\uD83D\uDCCC ' }), 'Pin to Timeline \u25BE');
    scope.on(pinButton, 'click', e => {
      const r = pinButton.getBoundingClientRect();
      onPin(event, e.clientX || r.left, e.clientY || r.bottom);
    });
    const pinRow = h(
      'div',
      { class: 'ev-detail-pinrow' },
      pinButton,
      pinnedLabel ? h('span', { class: 'ev-pin-status', text: `Pinned to: ${pinnedLabel}` }) : h('span', { class: 'ev-pin-status is-muted', text: 'Not pinned to the Incident Timeline.' })
    );

    setChildren(panel, header, grid, ...blocks, pinRow);
  }

  render();

  return {
    el,
    show(event) {
      current = event;
      render();
    },
    refresh() {
      render();
    },
    get current() {
      return current;
    }
  };
}
