import { h } from '../core/dom.js';
import { shortSize } from '../core/format.js';
import { formatTime } from '../core/time.js';
import { TAG_LABEL, anomalies } from '../core/evidence-model.js';

/**
 * Sortable result table (top-right pane), Autopsy naming. Columns: Tag badge, Name, Location, Modified Time (+0700),
 * Created Time, Size, Status. Sorting Modified and Size helps the player spot post-02:10 edits and size anomalies; rows with
 * an anomaly carry a marker. Events are delegated, so rendering adds no listeners.
 *
 * @param {{
 *   scope: import('../core/lifecycle.js').Scope,
 *   cutoffMs: number,
 *   tags: Map<string, string>,
 *   onSelect?: (file: any | null) => void,
 *   onContextMenu?: (file: any, x: number, y: number) => void
 * }} config
 */
export function createFileTable({ scope, cutoffMs, tags, onSelect, onContextMenu }) {
  const COLUMNS = [
    { id: 'tag', label: '', sortable: false, className: 'fv-col-tag' },
    { id: 'name', label: 'Name', className: 'fv-col-name', value: f => f.name },
    { id: 'dir', label: 'Location', className: 'fv-col-path', value: f => f.dir },
    { id: 'modified', label: 'Modified Time (+0700)', className: 'fv-col-mtime', value: f => f.modified ?? 0 },
    { id: 'created', label: 'Created Time', className: 'fv-col-ctime', value: f => f.created ?? 0 },
    { id: 'size', label: 'Size', className: 'fv-col-size', align: 'right', value: f => f.size ?? 0 },
    { id: 'status', label: 'Status', className: 'fv-col-status', value: f => f.status }
  ];

  let rows = [];
  let view = [];
  let sort = null;
  let selectedId = null;

  const thead = h('thead');
  const tbody = h('tbody');
  const table = h('table', { class: 'fv-table', role: 'grid', 'aria-label': 'Evidence files' }, thead, tbody);
  const scroll = h('div', { class: 'fv-grid-scroll sunken', tabIndex: -1 }, table);
  const emptyText = h('p', { text: 'No files match the current selection and filters.' });
  const empty = h('div', { class: 'fv-empty', hidden: true }, emptyText);
  const el = h('div', { class: 'fv-grid' }, scroll, empty);

  function compareRows(a, b) {
    const col = COLUMNS.find(c => c.id === sort.id);
    const av = col.value(a);
    const bv = col.value(b);
    let result = typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: 'base' });
    if (result === 0) result = a.name.localeCompare(b.name);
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
          if (col.sortable === false) th.append(h('span', { class: 'fv-tag-head', 'aria-hidden': 'true', title: 'Tag', text: '\u25C6' }));
          else
            th.append(
              h(
                'button',
                { type: 'button', class: 'fv-th', 'data-sort': col.id, title: `Sort by ${col.label}` },
                h('span', { text: col.label }),
                h('span', { class: 'fv-sort-glyph', 'aria-hidden': 'true', text: active ? (sort.dir === 'asc' ? '\u25B2' : '\u25BC') : '' })
              )
            );
          return th;
        })
      )
    );
  }

  function tagBadge(file) {
    const tag = tags.get(file.id);
    if (!tag) return h('span', { class: 'fv-badge fv-badge-none', 'aria-hidden': 'true' });
    return h('span', { class: `fv-badge fv-badge-${tag}`, title: TAG_LABEL[tag], text: TAG_LABEL[tag][0] });
  }

  function renderBody() {
    view = sort ? [...rows].sort(compareRows) : rows;
    const rowEls = view.map(file => {
      const tag = tags.get(file.id);
      const flags = anomalies(file, cutoffMs);
      const tr = h('tr', {
        'data-id': file.id,
        tabIndex: -1,
        'aria-selected': String(file.id === selectedId),
        class: `${file.id === selectedId ? 'is-selected' : ''}${tag ? ` is-${tag}` : ''}${flags.length ? ' is-anomaly' : ''}${file.status === 'deleted' ? ' is-deleted' : ''}`.trim()
      });
      for (const col of COLUMNS) {
        const td = h('td', { class: `${col.className ?? ''}${col.align === 'right' ? ' is-right' : ''}`.trim() });
        if (col.id === 'tag') td.append(tagBadge(file));
        else if (col.id === 'name') {
          td.append(h('span', { class: 'fv-name-text', text: file.name }));
          if (flags.length) td.append(h('span', { class: 'fv-anomaly', title: `Anomaly: ${flags.join(', ')}`, 'aria-label': `Anomaly: ${flags.join(', ')}`, text: ' \u26A0' }));
        } else if (col.id === 'modified') td.textContent = formatTime(file.modified);
        else if (col.id === 'created') td.textContent = formatTime(file.created);
        else if (col.id === 'size') td.textContent = shortSize(file.size);
        else if (col.id === 'status') {
          td.append(h('span', { class: `fv-status fv-status-${file.status}`, text: file.status === 'deleted' ? 'Deleted' : 'Active' }));
        } else td.textContent = String(col.value(file) ?? '');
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
    return selectedId === null ? null : view.find(f => f.id === selectedId) ?? null;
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

  scope.on(tbody, 'contextmenu', event => {
    const tr = /** @type {HTMLElement} */ (event.target).closest('tr[data-id]');
    if (!tr) return;
    event.preventDefault();
    setSelected(tr.dataset.id);
    const file = view.find(f => f.id === tr.dataset.id);
    if (file) onContextMenu?.(file, event.clientX, event.clientY);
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
      const stillThere = selectedId !== null && rows.some(f => f.id === selectedId);
      if (selectedId !== null && !stillThere) {
        selectedId = null;
        onSelect?.(null);
      }
      renderBody();
    },
    /** Re-paint tag badges and row tag classes in place (after a tag change). */
    refreshTags() {
      for (const tr of tbody.querySelectorAll('tr[data-id]')) {
        const file = view.find(f => f.id === tr.dataset.id);
        if (!file) continue;
        tr.classList.remove('is-restore', 'is-quarantine', 'is-evidence');
        const tag = tags.get(file.id);
        if (tag) tr.classList.add(`is-${tag}`);
        const cell = tr.querySelector('.fv-col-tag');
        if (cell) cell.replaceChildren(tagBadge(file));
      }
    },
    /** The message shown when the list is empty (for example before a data source is added). */
    setEmptyMessage(text) {
      emptyText.textContent = text;
    },
    getSelected,
    select(id) {
      setSelected(id);
    },
    focus() {
      (tbody.querySelector('tr[tabindex="0"]') ?? scroll).focus();
    },
    get rowCount() {
      return view.length;
    }
  };
}
