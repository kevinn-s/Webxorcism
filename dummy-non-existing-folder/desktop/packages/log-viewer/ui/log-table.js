import { h } from '../core/dom.js';
import { formatBytes, statusBand } from '../core/format.js';

/**
 * Sortable log table for the Log Viewer. One row per request. Columns: Flag, Timestamp, IP, Method,
 * URL / Path, Status, Size. Status is colour coded; Timestamp and Size sort so the ~3.4 KB anomaly is easy
 * to find. Rows are re-rendered in one pass and events are delegated, so rendering never adds listeners.
 *
 * @param {{
 *   scope: import('../core/lifecycle.js').Scope,
 *   flagged: Set<number>,
 *   onSelect?: (row: any | null) => void,
 *   onToggleFlag?: (row: any) => void,
 *   onContextMenu?: (row: any, x: number, y: number) => void
 * }} config
 */
export function createLogTable({ scope, flagged, onSelect, onToggleFlag, onContextMenu }) {
  const COLUMNS = [
    { id: 'flag', label: '', sortable: false, className: 'logv-col-flag' },
    { id: 'timestamp', label: 'Timestamp (+0700)', className: 'logv-col-time', value: r => r.seconds, text: r => r.clock },
    { id: 'ip', label: 'IP Address', className: 'logv-col-ip', value: r => r.ip, text: r => r.ip },
    { id: 'method', label: 'Method', className: 'logv-col-method', value: r => r.method, text: r => r.method },
    { id: 'path', label: 'URL / Path', className: 'logv-col-path', value: r => r.path, text: r => r.path },
    { id: 'status', label: 'Status', className: 'logv-col-status', align: 'right', value: r => r.status },
    { id: 'bytes', label: 'Size (Bytes)', className: 'logv-col-bytes', align: 'right', value: r => r.bytes, text: r => formatBytes(r.bytes) }
  ];

  /** @type {any[]} */
  let rows = [];
  /** @type {any[]} */
  let view = [];
  /** @type {{ id: string, dir: 'asc' | 'desc' } | null} */
  let sort = null;
  let selectedLine = null;

  const thead = h('thead');
  const tbody = h('tbody');
  const table = h('table', { class: 'logv-table', role: 'grid', 'aria-label': 'Access log entries' }, thead, tbody);
  const scroll = h('div', { class: 'logv-grid-scroll sunken', tabIndex: -1 }, table);
  const empty = h('div', { class: 'logv-empty', hidden: true }, h('p', { text: 'No entries match the current filters.' }));
  const el = h('div', { class: 'logv-grid' }, scroll, empty);

  function compareRows(a, b) {
    const col = COLUMNS.find(c => c.id === sort.id);
    if (!col) return 0;
    const av = col.value(a);
    const bv = col.value(b);
    let result;
    if (typeof av === 'number' && typeof bv === 'number') result = av - bv;
    else result = String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: 'base' });
    if (result === 0) result = a.line - b.line; // stable within equal keys
    return sort.dir === 'asc' ? result : -result;
  }

  function renderHead() {
    thead.replaceChildren(
      h(
        'tr',
        {},
        ...COLUMNS.map(col => {
          const active = sort?.id === col.id;
          const th = h('th', {
            scope: 'col',
            class: `${col.className ?? ''}${col.align === 'right' ? ' is-right' : ''}`.trim(),
            'aria-sort': active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : col.sortable === false ? null : 'none'
          });
          if (col.sortable === false) {
            if (col.id === 'flag') th.append(h('span', { class: 'logv-flag-head', 'aria-hidden': 'true', title: 'Suspicious', text: '\u2691' }));
            else th.textContent = col.label;
          } else {
            th.append(
              h(
                'button',
                { type: 'button', class: 'logv-th', 'data-sort': col.id, title: `Sort by ${col.label}` },
                h('span', { text: col.label }),
                h('span', { class: 'logv-sort-glyph', 'aria-hidden': 'true', text: active ? (sort.dir === 'asc' ? '\u25B2' : '\u25BC') : '' })
              )
            );
          }
          return th;
        })
      )
    );
  }

  function flagCell(row) {
    const on = flagged.has(row.line);
    return h('button', {
      type: 'button',
      class: `logv-flag-btn${on ? ' is-on' : ''}`,
      'aria-pressed': String(on),
      'aria-label': on ? `Unflag line ${row.line}` : `Flag line ${row.line} as suspicious`,
      title: on ? 'Flagged as suspicious' : 'Flag as suspicious',
      'data-flag': String(row.line),
      text: on ? '\u2691' : '\u2690'
    });
  }

  function renderBody() {
    view = sort ? [...rows].sort(compareRows) : rows;
    const rowEls = view.map(row => {
      const isFlagged = flagged.has(row.line);
      const tr = h('tr', {
        'data-line': String(row.line),
        tabIndex: -1,
        'aria-selected': String(row.line === selectedLine),
        class: `${row.line === selectedLine ? 'is-selected' : ''}${isFlagged ? ' is-flagged' : ''}`.trim()
      });
      for (const col of COLUMNS) {
        const td = h('td', { class: `${col.className ?? ''}${col.align === 'right' ? ' is-right' : ''}`.trim() });
        if (col.id === 'flag') td.append(flagCell(row));
        else if (col.id === 'status') {
          td.append(h('span', { class: `logv-status logv-status-${statusBand(row.status)}`, text: String(row.status) }));
        } else td.textContent = col.text ? col.text(row) : String(col.value(row) ?? '');
        tr.append(td);
      }
      return tr;
    });
    tbody.replaceChildren(...rowEls);
    const focusTarget = tbody.querySelector('tr[aria-selected="true"]') ?? tbody.querySelector('tr');
    if (focusTarget) focusTarget.tabIndex = 0;
    empty.hidden = view.length > 0;
    table.hidden = view.length === 0;
  }

  function setSelected(line, { focus = false, notify = true } = {}) {
    const previous = selectedLine;
    selectedLine = line;
    for (const tr of tbody.querySelectorAll('tr')) {
      const on = tr.dataset.line === String(line);
      tr.setAttribute('aria-selected', String(on));
      tr.classList.toggle('is-selected', on);
      tr.tabIndex = on ? 0 : -1;
      if (on && focus) tr.focus();
    }
    if (line === null) {
      const first = tbody.querySelector('tr');
      if (first) first.tabIndex = 0;
    }
    if (notify && previous !== line) onSelect?.(getSelected());
  }

  function getSelected() {
    return selectedLine === null ? null : view.find(r => r.line === selectedLine) ?? null;
  }

  // Sorting
  scope.on(thead, 'click', event => {
    const button = /** @type {HTMLElement} */ (event.target).closest('button[data-sort]');
    if (!button) return;
    const id = button.dataset.sort;
    sort = sort?.id === id ? (sort.dir === 'asc' ? { id, dir: 'desc' } : null) : { id, dir: 'asc' };
    renderHead();
    renderBody();
    thead.querySelector(`button[data-sort="${CSS.escape(id)}"]`)?.focus();
  });

  // Row selection and the flag toggle (delegated)
  scope.on(tbody, 'click', event => {
    const target = /** @type {HTMLElement} */ (event.target);
    const flagBtn = target.closest('button[data-flag]');
    const tr = target.closest('tr[data-line]');
    if (!tr) return;
    const row = view.find(r => r.line === Number(tr.dataset.line));
    if (flagBtn) {
      event.stopPropagation();
      if (row) onToggleFlag?.(row);
      return;
    }
    setSelected(Number(tr.dataset.line));
  });

  scope.on(tbody, 'contextmenu', event => {
    const tr = /** @type {HTMLElement} */ (event.target).closest('tr[data-line]');
    if (!tr) return;
    event.preventDefault();
    const row = view.find(r => r.line === Number(tr.dataset.line));
    if (row) onContextMenu?.(row, event.clientX, event.clientY);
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
    else if (event.key === 'PageDown') next = Math.min(trs.length - 1, current + 12);
    else if (event.key === 'PageUp') next = Math.max(0, current - 12);
    else if (event.key === ' ' || event.key === 'Enter') {
      if (current < 0) return;
      event.preventDefault();
      const row = view.find(r => r.line === Number(trs[current].dataset.line));
      if (row) onToggleFlag?.(row);
      return;
    } else return;
    event.preventDefault();
    if (next < 0) next = 0;
    setSelected(Number(trs[next].dataset.line), { focus: true });
    trs[next].scrollIntoView?.({ block: 'nearest' });
  });

  renderHead();
  renderBody();

  return {
    el,
    /** @param {any[]} next */
    setRows(next) {
      rows = Array.isArray(next) ? next : [];
      const stillThere = selectedLine !== null && rows.some(r => r.line === selectedLine);
      if (selectedLine !== null && !stillThere) {
        selectedLine = null;
        onSelect?.(null);
      }
      renderBody();
    },
    /** Re-paint only the flag state (cheap: toggles classes and glyphs in place). */
    refreshFlags() {
      for (const tr of tbody.querySelectorAll('tr[data-line]')) {
        const line = Number(tr.dataset.line);
        const on = flagged.has(line);
        tr.classList.toggle('is-flagged', on);
        const btn = tr.querySelector('button[data-flag]');
        if (btn) {
          btn.classList.toggle('is-on', on);
          btn.setAttribute('aria-pressed', String(on));
          btn.setAttribute('aria-label', on ? `Unflag line ${line}` : `Flag line ${line} as suspicious`);
          btn.title = on ? 'Flagged as suspicious' : 'Flag as suspicious';
          btn.textContent = on ? '\u2691' : '\u2690';
        }
      }
    },
    getSelected,
    select(line) {
      setSelected(line);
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
