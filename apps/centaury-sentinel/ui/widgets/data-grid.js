import { h } from '../../core/dom.js';
import { createStateBlock } from './state-block.js';

/**
 * Generic data grid used by every list in the application (events, data sources, alerts, history, statistics).
 * Sortable columns, single selection, keyboard navigation, and the three data states.
 * Rows are re-rendered in one pass. Events are delegated, so rendering never adds listeners.
 *
 * @template T
 * @typedef {{
 *   id: string,
 *   label: string,
 *   value: (row: T) => string | number | null | undefined,
 *   render?: (row: T) => Node | string,
 *   compare?: (a: T, b: T) => number,
 *   sortable?: boolean,
 *   width?: string,
 *   align?: 'left' | 'right',
 *   className?: string
 * }} GridColumn
 */

/** Default ordering: numbers numerically, text naturally, missing values last. */
function compareValues(a, b) {
  const aMissing = a === null || a === undefined || a === '';
  const bMissing = b === null || b === undefined || b === '';
  if (aMissing || bMissing) return aMissing === bMissing ? 0 : aMissing ? 1 : -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

/**
 * @template T
 * @param {{
 *   scope: import('../../core/lifecycle.js').Scope,
 *   ariaLabel: string,
 *   columns: Array<GridColumn<T>>,
 *   getRowId: (row: T, index: number) => string,
 *   onSelect?: (row: T | null) => void,
 *   onActivate?: (row: T) => void,
 *   empty?: { title: string, message?: string },
 *   wrap?: boolean,
 *   rowClass?: (row: T) => string
 * }} config
 */
export function createDataGrid({ scope, ariaLabel, columns, getRowId, onSelect, onActivate, empty = { title: 'No rows' }, wrap = false, rowClass }) {
  /** @type {Array<GridColumn<T>>} */
  let cols = columns;
  /** @type {T[]} */
  let rows = [];
  /** @type {T[]} */
  let view = [];
  /** @type {{ id: string, dir: 'asc' | 'desc' } | null} */
  let sort = null;
  let selectedId = null;
  let mode = 'ready';
  let emptyInfo = empty;

  const thead = h('thead');
  const tbody = h('tbody');
  const table = h('table', { class: 'sentinel-table', role: 'grid', 'aria-label': ariaLabel }, thead, tbody);
  const scroll = h('div', { class: 'sentinel-grid-scroll', tabIndex: -1 }, table);
  const state = createStateBlock({ scope, compact: true });
  const el = h('div', { class: `sentinel-grid sunken${wrap ? ' is-wrapped' : ''}` }, scroll, state.el);

  const idOf = (row, index) => getRowId(row, index);

  function compareRows(a, b) {
    const col = cols.find(c => c.id === sort.id);
    if (!col) return 0;
    const result = col.compare ? col.compare(a, b) : compareValues(col.value(a), col.value(b));
    return sort.dir === 'asc' ? result : -result;
  }

  function renderHead() {
    thead.replaceChildren(
      h(
        'tr',
        {},
        ...cols.map(col => {
          const sortable = col.sortable !== false;
          const active = sort?.id === col.id;
          const th = h('th', {
            scope: 'col',
            class: `${col.className ?? ''}${col.align === 'right' ? ' is-right' : ''}`.trim(),
            style: col.width ? `width:${col.width}` : '',
            'aria-sort': active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : sortable ? 'none' : null
          });
          if (sortable) {
            th.append(
              h(
                'button',
                { type: 'button', class: 'sentinel-th', 'data-sort': col.id, title: `Sort by ${col.label}` },
                h('span', { text: col.label }),
                h('span', { class: 'sentinel-sort-glyph', 'aria-hidden': 'true', text: active ? (sort.dir === 'asc' ? '\u25B2' : '\u25BC') : '' })
              )
            );
          } else th.textContent = col.label;
          return th;
        })
      )
    );
  }

  function firstFocusable() {
    return tbody.querySelector('tr[aria-selected="true"]') ?? tbody.querySelector('tr');
  }

  function renderBody() {
    view = sort ? [...rows].sort(compareRows) : [...rows];
    const rowEls = view.map((row, index) => {
      const id = idOf(row, index);
      const tr = h('tr', { 'data-id': id, tabIndex: -1, 'aria-selected': String(id === selectedId), class: `${id === selectedId ? 'is-selected' : ''} ${rowClass?.(row) ?? ''}`.trim() });
      for (const col of cols) {
        const content = col.render ? col.render(row) : (col.value(row) ?? '');
        tr.append(h('td', { class: `${col.className ?? ''}${col.align === 'right' ? ' is-right' : ''}`.trim() }, content instanceof Node ? content : String(content)));
      }
      return tr;
    });
    tbody.replaceChildren(...rowEls);
    const focusTarget = firstFocusable();
    if (focusTarget) focusTarget.tabIndex = 0;
    syncState();
  }

  function syncState() {
    if (mode === 'ready' && view.length === 0) {
      table.hidden = true;
      state.show('empty', emptyInfo);
    } else if (mode === 'ready') {
      table.hidden = false;
      state.hide();
    }
  }

  function setSelected(id, { focus = false, notify = true } = {}) {
    const previous = selectedId;
    selectedId = id;
    for (const tr of tbody.querySelectorAll('tr')) {
      const on = tr.dataset.id === id;
      tr.setAttribute('aria-selected', String(on));
      tr.classList.toggle('is-selected', on);
      tr.tabIndex = on ? 0 : -1;
      if (on && focus) tr.focus();
    }
    if (id === null) {
      const first = tbody.querySelector('tr');
      if (first) first.tabIndex = 0;
    }
    if (notify && previous !== id) {
      const row = id === null ? null : (view.find((r, i) => idOf(r, i) === id) ?? null);
      onSelect?.(row);
    }
  }

  scope.on(thead, 'click', event => {
    const button = /** @type {HTMLElement} */ (event.target).closest('button[data-sort]');
    if (!button) return;
    const id = button.dataset.sort;
    sort = sort?.id === id ? (sort.dir === 'asc' ? { id, dir: 'desc' } : null) : { id, dir: 'asc' };
    renderHead();
    renderBody();
    thead.querySelector(`button[data-sort="${CSS.escape(id)}"]`)?.focus();
  });

  scope.on(tbody, 'click', event => {
    const tr = /** @type {HTMLElement} */ (event.target).closest('tr[data-id]');
    if (tr) setSelected(tr.dataset.id);
  });

  scope.on(tbody, 'dblclick', event => {
    const tr = /** @type {HTMLElement} */ (event.target).closest('tr[data-id]');
    if (!tr) return;
    const row = view.find((r, i) => idOf(r, i) === tr.dataset.id);
    if (row) onActivate?.(row);
  });

  scope.on(tbody, 'keydown', event => {
    const trs = [...tbody.querySelectorAll('tr')];
    if (!trs.length) return;
    const current = trs.findIndex(tr => tr === document.activeElement || tr.contains(document.activeElement));
    let next = current;
    if (event.key === 'ArrowDown') next = Math.min(trs.length - 1, current + 1);
    else if (event.key === 'ArrowUp') next = Math.max(0, current - 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = trs.length - 1;
    else if (event.key === 'PageDown') next = Math.min(trs.length - 1, current + 10);
    else if (event.key === 'PageUp') next = Math.max(0, current - 10);
    else if (event.key === 'Enter' && current >= 0) {
      event.preventDefault();
      const row = view.find((r, i) => idOf(r, i) === trs[current].dataset.id);
      if (row) onActivate?.(row);
      return;
    } else return;
    event.preventDefault();
    if (next < 0) next = 0;
    setSelected(trs[next].dataset.id, { focus: true });
    trs[next].scrollIntoView?.({ block: 'nearest' });
  });

  renderHead();
  syncState();

  return {
    el,
    /** @param {T[]} next */
    setRows(next) {
      rows = Array.isArray(next) ? next : [];
      mode = 'ready';
      const stillThere = selectedId !== null && rows.some((row, i) => idOf(row, i) === selectedId);
      const lost = selectedId !== null && !stillThere;
      if (lost) selectedId = null;
      renderBody();
      if (lost) onSelect?.(null);
    },
    /** @param {Array<GridColumn<T>>} next */
    setColumns(next) {
      cols = next;
      if (sort && !cols.some(c => c.id === sort.id)) sort = null;
      renderHead();
      renderBody();
    },
    /** Switch between data states. 'ready' shows rows, or the empty state when there are none. */
    setMode(next, info = {}) {
      mode = next;
      if (next === 'ready') {
        syncState();
        return;
      }
      table.hidden = true;
      state.show(next, info);
    },
    setEmpty(info) {
      emptyInfo = info;
      syncState();
    },
    setWrap(on) {
      el.classList.toggle('is-wrapped', !!on);
    },
    getSelected() {
      return selectedId === null ? null : (view.find((r, i) => idOf(r, i) === selectedId) ?? null);
    },
    select(id) {
      setSelected(id);
    },
    clearSelection() {
      setSelected(null);
    },
    focus() {
      (tbody.querySelector('tr[tabindex="0"]') ?? scroll).focus();
    },
    get rowCount() {
      return view.length;
    },
    get rows() {
      return view;
    }
  };
}
