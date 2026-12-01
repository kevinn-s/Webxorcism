import { h, uid } from '../../core/dom.js';
import { formatCount, matchesText } from '../../core/format.js';
import { createPanel } from './panel.js';
import { createStateBlock } from './state-block.js';

/**
 * Field sidebar: selected fields, discovered fields with their top values, and a filter box.
 * Selecting a field adds it as a table column. Clicking a value adds `field="value"` to the search.
 *
 * @param {{
 *   scope: import('../../core/lifecycle.js').Scope,
 *   onToggleField: (name: string, selected: boolean) => void,
 *   onAddFilter: (name: string, value: string) => void
 * }} config
 */
export function createFieldSidebar({ scope, onToggleField, onAddFilter }) {
  /** @type {import('../../services/contracts.js').FieldSummary[]} */
  let fields = [];
  /** @type {Set<string>} */
  let selected = new Set();
  const expanded = new Set();
  let filter = '';

  const filterId = uid('field-filter');
  const filterInput = h('input', { id: filterId, type: 'search', class: 'sentinel-input', placeholder: 'Filter fields', autocomplete: 'off' });
  const filterRow = h('div', { class: 'sentinel-field-filter' }, h('label', { class: 'sentinel-sr', for: filterId, text: 'Filter fields' }), filterInput);

  const selectedPanel = createPanel({ scope, title: 'Selected Fields', id: uid('fields-selected'), collapsible: true });
  const otherPanel = createPanel({ scope, title: 'Interesting Fields', id: uid('fields-other'), collapsible: true });
  const state = createStateBlock({ scope, compact: true });
  const el = h('aside', { class: 'sentinel-fields', 'aria-label': 'Fields' }, filterRow, selectedPanel.el, otherPanel.el, state.el);

  function fieldItem(field) {
    const on = selected.has(field.name);
    const open = expanded.has(field.name);
    const valuesId = uid('field-values');
    const meta = [field.type, field.distinct === null ? null : `${formatCount(field.distinct)} distinct`, field.coverage === null ? null : `${Math.round(field.coverage * 100)}%`].filter(Boolean).join(', ');
    return h(
      'li',
      { class: 'sentinel-field', 'data-field': field.name },
      h(
        'div',
        { class: 'sentinel-field-row' },
        h('button', { type: 'button', class: 'sentinel-field-toggle', 'data-action': 'toggle', 'aria-pressed': String(on), title: on ? 'Remove from table' : 'Show as table column' }, h('span', { class: 'sentinel-check', 'aria-hidden': 'true', text: on ? '\u2713' : '' }), h('span', { class: 'sentinel-field-name', text: field.name })),
        h('button', { type: 'button', class: 'sentinel-field-values-toggle', 'data-action': 'expand', 'aria-expanded': String(open), 'aria-controls': valuesId, 'aria-label': `Top values of ${field.name}`, text: open ? '\u25BE' : '\u25B8' })
      ),
      h('span', { class: 'sentinel-field-meta', text: meta }),
      h(
        'ul',
        { class: 'sentinel-field-values', id: valuesId, hidden: !open },
        ...(field.top.length
          ? field.top.map(v => h('li', {}, h('button', { type: 'button', class: 'sentinel-link', 'data-action': 'filter', 'data-value': v.value, title: `Add ${field.name}="${v.value}" to the search`, text: v.value }), h('span', { class: 'sentinel-field-count', text: formatCount(v.count) })))
          : [h('li', { class: 'sentinel-field-none', text: 'No values reported.' })])
      )
    );
  }

  function render() {
    const visible = fields.filter(f => matchesText(f.name, filter));
    const chosen = visible.filter(f => selected.has(f.name));
    const rest = visible.filter(f => !selected.has(f.name));
    const list = items => h('ul', { class: 'sentinel-field-list' }, ...items.map(fieldItem));
    const none = text => h('p', { class: 'sentinel-field-empty', text });
    selectedPanel.body.replaceChildren(chosen.length ? list(chosen) : none(selected.size ? 'No selected fields match the filter.' : 'No fields selected.'));
    otherPanel.body.replaceChildren(rest.length ? list(rest) : none(fields.length ? 'No other fields match the filter.' : 'No fields discovered.'));
    const showPanels = fields.length > 0;
    selectedPanel.el.hidden = !showPanels;
    otherPanel.el.hidden = !showPanels;
    filterInput.disabled = !showPanels;
    if (!showPanels) state.show('empty', { title: 'No fields', message: 'Run a search to discover fields.' });
    else state.hide();
  }

  scope.on(filterInput, 'input', () => {
    filter = filterInput.value;
    render();
  });

  scope.on(el, 'click', event => {
    const target = /** @type {HTMLElement} */ (event.target).closest('button[data-action]');
    const item = target?.closest('li[data-field]');
    if (!target || !item) return;
    const name = item.dataset.field;
    const action = target.dataset.action;
    if (action === 'toggle') {
      const next = !selected.has(name);
      if (next) selected.add(name);
      else selected.delete(name);
      onToggleField(name, next);
      render();
      el.querySelector(`li[data-field="${CSS.escape(name)}"] button[data-action="toggle"]`)?.focus();
    } else if (action === 'expand') {
      if (expanded.has(name)) expanded.delete(name);
      else expanded.add(name);
      render();
      el.querySelector(`li[data-field="${CSS.escape(name)}"] button[data-action="expand"]`)?.focus();
    } else if (action === 'filter') {
      onAddFilter(name, target.dataset.value);
    }
  });

  render();

  return {
    el,
    /** @param {import('../../services/contracts.js').FieldSummary[]} next @param {Iterable<string>} chosen */
    setFields(next, chosen) {
      fields = Array.isArray(next) ? next : [];
      selected = new Set(chosen);
      for (const name of [...expanded]) if (!fields.some(f => f.name === name)) expanded.delete(name);
      render();
    },
    /** Clear discovered fields (new search that produced none). */
    clear() {
      fields = [];
      expanded.clear();
      render();
    },
    setMode(mode, info) {
      if (mode === 'ready') return render();
      selectedPanel.el.hidden = true;
      otherPanel.el.hidden = true;
      filterInput.disabled = true;
      state.show(mode, info);
    }
  };
}
