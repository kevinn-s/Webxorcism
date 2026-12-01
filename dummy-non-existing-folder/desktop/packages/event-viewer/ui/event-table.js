import { h } from '../core/dom.js';
import { formatTime } from '../core/time.js';
import { LEVEL_META } from '../core/event-model.js';
import { levelIcon } from './icon.js';

/**
 * Sortable event list (center-top pane), classic Event Viewer columns: Type (retro level icon), Date & Time
 * (+0700), Source, Event ID, User. Defaults to newest-first; sortable by every column except the icon, with
 * Date & Time and Event ID being the ones the task calls out. Events are delegated, so rendering adds no
 * listeners. A row carrying a pinned timeline marker shows a small pin glyph.
 *
 * @param {{
 *   scope: import('../core/lifecycle.js').Scope,
 *   isPinned: (eventId: string) => boolean,
 *   onSelect?: (event: any | null) => void,
 *   onContextMenu?: (event: any, x: number, y: number) => void
 * }} config
 */
export function createEventTable({ scope, isPinned, onSelect, onContextMenu }) {
  const COLUMNS = [
    { id: 'type', label: 'Type', sortable: true, className: 'ev-col-type', value: e => e.level },
    { id: 'time', label: 'Date & Time (+0700)', className: 'ev-col-time', value: e => e.time },
    { id: 'source', label: 'Source', className: 'ev-col-source', value: e => e.source },
    { id: 'eventId', label: 'Event ID', className: 'ev-col-id', align: 'right', value: e => e.eventId },
    { id: 'user', label: 'User', className: 'ev-col-user', value: e => e.user }
  ];

  let rows = [];
  let view = [];
  /** Classic default: newest first. */
  let sort = { id: 'time', dir: 'desc' };
  let selectedId = null;

  const thead = h('thead');
  const tbody = h('tbody');
  const table = h('table', { class: 'ev-table', role: 'grid', 'aria-label': 'Event list' }, thead, tbody);
  const scroll = h('div', { class: 'ev-grid-scroll sunken', tabIndex: -1 }, table);
  const empty = h('div', { class: 'ev-empty', hidden: true }, h('p', { text: 'There are no events that match the current filter.' }));
  const el = h('div', { class: 'ev-grid' }, scroll, empty);

  function compareRows(a, b) {
    const col = COLUMNS.find(c => c.id === sort.id);
    const av = col.value(a);
    const bv = col.value(b);
    let result = typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: 'base' });
    if (result === 0) result = a.time - b.time;
    if (result === 0) result = a.id.localeCompare(b.id);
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
            'aria-sort': active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'
          });
          th.append(
            h(
              'button',
              { type: 'button', class: 'ev-th', 'data-sort': col.id, title: `Sort by ${col.label}` },
              h('span', { text: col.label }),
              h('span', { class: 'ev-sort-glyph', 'aria-hidden': 'true', text: active ? (sort.dir === 'asc' ? '\u25B2' : '\u25BC') : '' })
            )
          );
          return th;
        })
      )
    );
  }

  function renderBody() {
    view = [...rows].sort(compareRows);
    const rowEls = view.map(event => {
      const tr = h('tr', {
        'data-id': event.id,
        tabIndex: -1,
        'aria-selected': String(event.id === selectedId),
        class: `${event.id === selectedId ? 'is-selected' : ''}${isPinned(event.id) ? ' is-pinned' : ''}`.trim()
      });
      for (const col of COLUMNS) {
        const td = h('td', { class: `${col.className ?? ''}${col.align === 'right' ? ' is-right' : ''}`.trim() });
        if (col.id === 'type') {
          const meta = LEVEL_META[event.level] ?? LEVEL_META.Information;
          td.append(h('span', { class: 'ev-type-icon', title: meta.short, 'aria-label': meta.short, innerHTML: levelIcon(meta.icon) }), h('span', { class: 'ev-type-label', text: meta.short }));
        } else if (col.id === 'time') {
          td.textContent = formatTime(event.time);
          if (isPinned(event.id)) td.prepend(h('span', { class: 'ev-pin-glyph', title: 'Pinned to Incident Timeline', 'aria-label': 'Pinned to Incident Timeline', text: '\uD83D\uDCCC ' }));
        } else if (col.id === 'eventId') td.textContent = String(event.eventId);
        else td.textContent = String(col.value(event) ?? '');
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
    if (notify && previous !== id) onSelect?.(getSelected());
  }

  function getSelected() {
    return selectedId === null ? null : view.find(e => e.id === selectedId) ?? null;
  }

  scope.on(thead, 'click', event => {
    const button = /** @type {HTMLElement} */ (event.target).closest('button[data-sort]');
    if (!button) return;
    const id = button.dataset.sort;
    // Three-state is unnecessary here; classic behaviour toggles asc/desc per column.
    sort = sort?.id === id ? { id, dir: sort.dir === 'asc' ? 'desc' : 'asc' } : { id, dir: id === 'time' ? 'desc' : 'asc' };
    renderHead();
    renderBody();
    thead.querySelector(`button[data-sort="${CSS.escape(id)}"]`)?.focus();
  });

  scope.on(tbody, 'click', event => {
    const tr = /** @type {HTMLElement} */ (event.target).closest('tr[data-id]');
    if (tr) setSelected(tr.dataset.id);
  });

  scope.on(tbody, 'contextmenu', event => {
    const tr = /** @type {HTMLElement} */ (event.target).closest('tr[data-id]');
    if (!tr) return;
    event.preventDefault();
    setSelected(tr.dataset.id);
    const row = view.find(e => e.id === tr.dataset.id);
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
    else return;
    event.preventDefault();
    if (next < 0) next = 0;
    setSelected(trs[next].dataset.id, { focus: true });
    trs[next].scrollIntoView?.({ block: 'nearest' });
  });

  renderHead();
  renderBody();

  return {
    el,
    setRows(next) {
      rows = Array.isArray(next) ? next : [];
      const stillThere = selectedId !== null && rows.some(e => e.id === selectedId);
      if (selectedId !== null && !stillThere) {
        selectedId = null;
        onSelect?.(null);
      }
      renderBody();
    },
    /** Re-paint pin markers in place after a timeline change (no reflow of the selection). */
    refreshPins() {
      for (const tr of tbody.querySelectorAll('tr[data-id]')) {
        const on = isPinned(tr.dataset.id);
        tr.classList.toggle('is-pinned', on);
        const timeCell = tr.querySelector('.ev-col-time');
        const glyph = timeCell?.querySelector('.ev-pin-glyph');
        if (on && !glyph && timeCell) timeCell.prepend(h('span', { class: 'ev-pin-glyph', title: 'Pinned to Incident Timeline', 'aria-label': 'Pinned to Incident Timeline', text: '\uD83D\uDCCC ' }));
        else if (!on && glyph) glyph.remove();
      }
    },
    getSelected,
    select(id) {
      setSelected(id, { focus: false });
    },
    focus() {
      (tbody.querySelector('tr[tabindex="0"]') ?? scroll).focus();
    },
    get rowCount() {
      return view.length;
    }
  };
}
