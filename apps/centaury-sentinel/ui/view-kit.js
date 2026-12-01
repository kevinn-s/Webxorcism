import { h, uid } from '../core/dom.js';

/** Toolbar row used at the top of every view. Pass buttons, selects and inputs as children. */
export function toolbar(label, ...children) {
  return h('div', { class: 'sentinel-toolbar', role: 'toolbar', 'aria-label': label }, ...children);
}

/** Standard Win98 push button. */
export function pushButton(text, props = {}) {
  return h('button', { type: 'button', class: 'win-button', text, ...props });
}

/**
 * Select with a visible label.
 * @param {string} label
 * @param {Array<{ value: string, label: string }>} items
 * @param {string} [value]
 */
export function labelledSelect(label, items, value) {
  const id = uid('sel');
  const select = h('select', { id, class: 'sentinel-select' }, ...items.map(i => h('option', { value: i.value, text: i.label })));
  if (value !== undefined) select.value = value;
  return { el: h('span', { class: 'sentinel-labelled' }, h('label', { for: id, text: label }), select), select };
}

/** Search box with a visible label. */
export function labelledInput(label, placeholder = '') {
  const id = uid('inp');
  const input = h('input', { id, type: 'search', class: 'sentinel-input', placeholder, autocomplete: 'off' });
  return { el: h('span', { class: 'sentinel-labelled' }, h('label', { for: id, text: label }), input), input };
}

/** One-line summary under a toolbar. Announced politely when it changes. */
export function summaryLine() {
  return h('p', { class: 'sentinel-summary', role: 'status' });
}

/** Marker plus text, so state is never conveyed by color alone. */
export function badge(kind, text) {
  return h('span', { class: `sentinel-badge is-${kind}` }, h('span', { class: 'sentinel-badge-mark', 'aria-hidden': 'true' }), h('span', { text }));
}
