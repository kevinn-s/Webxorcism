import { h, uid } from '../../core/dom.js';
import { formatCount, formatTimestamp, truncate } from '../../core/format.js';
import { PAGE_SIZES } from '../../core/options.js';
import { createDataGrid } from './data-grid.js';

/**
 * Reusable event table: a data grid with event columns, optional extra field columns and a pager.
 * It knows nothing about where events come from; callers hand it a page of results.
 *
 * @param {{
 *   scope: import('../../core/lifecycle.js').Scope,
 *   options: { get(): any, subscribe(fn: (o: any) => void): () => void },
 *   ariaLabel?: string,
 *   onSelect?: (event: import('../../services/contracts.js').SentinelEvent | null) => void,
 *   onPage?: (page: number) => void,
 *   onPageSize?: (size: number) => void
 * }} config
 */
export function createEventTable({ scope, options, ariaLabel = 'Events', onSelect, onPage, onPageSize }) {
  /** @type {string[]} */
  let extraFields = [];
  let page = 1;
  let pageSize = options.get().pageSize;
  let total = 0;
  let hasResults = false;

  const buildColumns = () => [
    { id: 'time', label: 'Time', value: e => e.time, render: e => formatTimestamp(e.time, options.get().timezone), width: '150px', className: 'is-nowrap' },
    { id: 'host', label: 'Host', value: e => e.host, width: '90px' },
    { id: 'source', label: 'Source', value: e => e.source, width: '110px' },
    { id: 'sourcetype', label: 'Sourcetype', value: e => e.sourcetype, width: '100px' },
    ...extraFields.map(name => ({ id: `field:${name}`, label: name, value: e => e.fields?.[name] ?? null, render: e => String(e.fields?.[name] ?? ''), width: '110px' })),
    { id: 'raw', label: 'Event', value: e => e.raw, render: e => (options.get().wrapRaw ? e.raw : truncate(e.raw, 300)), className: 'is-raw' }
  ];

  const grid = createDataGrid({
    scope,
    ariaLabel,
    columns: buildColumns(),
    getRowId: (event, index) => event.id ?? String(index),
    onSelect: event => onSelect?.(event),
    wrap: options.get().wrapRaw,
    empty: { title: 'No events available' }
  });

  const summary = h('span', { class: 'sentinel-pager-summary', role: 'status' });
  const pageLabel = h('span', { class: 'sentinel-pager-page' });
  const sizeId = uid('page-size');
  const sizeSelect = h(
    'select',
    { id: sizeId, class: 'sentinel-select' },
    ...PAGE_SIZES.map(size => h('option', { value: String(size), text: String(size) }))
  );
  const button = (label, name, text) => h('button', { type: 'button', class: 'win-button sentinel-pager-button', 'data-page': name, 'aria-label': label, text });
  const first = button('First page', 'first', '|<');
  const prev = button('Previous page', 'prev', '<');
  const next = button('Next page', 'next', '>');
  const last = button('Last page', 'last', '>|');
  const pager = h(
    'div',
    { class: 'sentinel-pager' },
    summary,
    h('span', { class: 'sentinel-pager-controls' }, first, prev, pageLabel, next, last),
    h('label', { class: 'sentinel-pager-size', for: sizeId }, 'Per page', sizeSelect)
  );
  sizeSelect.value = String(pageSize);
  const el = h('div', { class: 'sentinel-event-table' }, grid.el, pager);

  const pageCount = () => Math.max(1, Math.ceil(total / pageSize));

  function paintPager() {
    const pages = pageCount();
    summary.textContent = hasResults ? `${formatCount(total)} ${total === 1 ? 'event' : 'events'}` : 'No results';
    pageLabel.textContent = `Page ${page} of ${pages}`;
    first.disabled = prev.disabled = !hasResults || page <= 1;
    next.disabled = last.disabled = !hasResults || page >= pages;
    sizeSelect.disabled = !hasResults;
  }

  scope.on(pager, 'click', event => {
    const target = /** @type {HTMLElement} */ (event.target).closest('button[data-page]');
    if (!target || target.disabled) return;
    const pages = pageCount();
    const to = { first: 1, prev: page - 1, next: page + 1, last: pages }[target.dataset.page];
    if (to !== undefined && to >= 1 && to <= pages && to !== page) onPage?.(to);
  });

  scope.on(sizeSelect, 'change', () => {
    const size = Number(sizeSelect.value);
    if (PAGE_SIZES.includes(size)) onPageSize?.(size);
  });

  scope.add(
    options.subscribe(next => {
      grid.setWrap(next.wrapRaw);
      if (next.pageSize !== pageSize) {
        pageSize = next.pageSize;
        sizeSelect.value = String(pageSize);
      }
      grid.setColumns(buildColumns());
      paintPager();
    })
  );

  paintPager();

  return {
    el,
    /**
     * @param {{ events: import('../../services/contracts.js').SentinelEvent[], total: number, page: number, pageSize: number }} results
     */
    setResults(results) {
      hasResults = true;
      total = results.total;
      page = results.page;
      pageSize = results.pageSize;
      sizeSelect.value = String(pageSize);
      grid.setRows(results.events);
      if (!results.events.length) grid.setEmpty({ title: 'No matching events', message: 'The search finished without results. Widen the time range or change the search.' });
      paintPager();
    },
    /** Clear results and show a non-data state. @param {'ready' | 'loading' | 'error'} mode */
    setMode(mode, info) {
      if (mode !== 'ready') hasResults = false;
      grid.setMode(mode, info);
      paintPager();
    },
    /** Show the empty state with no results (before a search, or after one that could not run). */
    reset(info) {
      hasResults = false;
      total = 0;
      page = 1;
      grid.setRows([]);
      grid.setEmpty(info);
      paintPager();
    },
    /** @param {string[]} names */
    setSelectedFields(names) {
      extraFields = [...names];
      grid.setColumns(buildColumns());
    },
    getSelected: () => grid.getSelected(),
    clearSelection: () => grid.clearSelection(),
    focus: () => grid.focus(),
    get rowCount() {
      return grid.rowCount;
    }
  };
}
