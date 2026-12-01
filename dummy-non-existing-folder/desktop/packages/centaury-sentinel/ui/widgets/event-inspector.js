import { h } from '../../core/dom.js';
import { formatTimestamp } from '../../core/format.js';
import { createStateBlock } from './state-block.js';

/**
 * Detail pane for one event: every field as name and value, plus the raw text with a copy button.
 * @param {{
 *   scope: import('../../core/lifecycle.js').Scope,
 *   options: { get(): any },
 *   onClose: () => void,
 *   copy: (text: string) => Promise<boolean>
 * }} config
 */
export function createEventInspector({ scope, options, onClose, copy }) {
  /** @type {import('../../services/contracts.js').SentinelEvent | null} */
  let current = null;
  const closeButton = h('button', { type: 'button', class: 'win-button sentinel-small-button', 'aria-label': 'Close event details', text: 'Close' });
  const head = h('div', { class: 'sentinel-inspector-head' }, h('h3', { class: 'sentinel-inspector-title', text: 'Event Details' }), closeButton);
  const content = h('div', { class: 'sentinel-inspector-content', hidden: true });
  const state = createStateBlock({ scope, compact: true });
  const el = h('aside', { class: 'sentinel-inspector', 'aria-label': 'Event details' }, head, content, state.el);

  scope.on(closeButton, 'click', () => onClose());

  scope.on(content, 'click', async event => {
    const button = /** @type {HTMLElement} */ (event.target).closest('button[data-action="copy"]');
    if (!button || !current) return;
    const ok = await copy(current.raw);
    if (scope.disposed) return;
    const note = content.querySelector('.sentinel-copy-note');
    if (note) note.textContent = ok ? 'Copied to clipboard.' : 'Copy failed. Select the text and press Ctrl+C.';
  });

  function show(event) {
    current = event;
    if (!event) {
      content.hidden = true;
      content.replaceChildren();
      state.show('empty', { title: 'No event selected', message: 'Select an event in the table to see its fields.' });
      return;
    }
    state.hide();
    content.hidden = false;
    const zone = options.get().timezone;
    const rows = [
      ['time', formatTimestamp(event.time, zone)],
      ['host', event.host],
      ['source', event.source],
      ['sourcetype', event.sourcetype],
      ...(event.index ? [['index', event.index]] : []),
      ...Object.entries(event.fields ?? {}).map(([name, value]) => [name, value === null ? '' : String(value)])
    ];
    content.replaceChildren(
      h(
        'table',
        { class: 'sentinel-kv' },
        h('caption', { class: 'sentinel-sr', text: 'Event fields' }),
        h('tbody', {}, ...rows.map(([name, value]) => h('tr', {}, h('th', { scope: 'row', text: name }), h('td', { text: value }))))
      ),
      h('div', { class: 'sentinel-raw-head' }, h('strong', { text: 'Raw event' }), h('button', { type: 'button', class: 'win-button sentinel-small-button', 'data-action': 'copy', text: 'Copy Raw' })),
      h('pre', { class: 'sentinel-raw sunken', tabIndex: 0, 'aria-label': 'Raw event text', text: event.raw }),
      h('p', { class: 'sentinel-copy-note', role: 'status' })
    );
  }

  show(null);
  return { el, show, closeButton };
}
