import { h } from '../core/dom.js';
import { formatTimestampShort, matchesText, truncate } from '../core/format.js';
import { describeRange } from '../core/time-range.js';
import { createDataGrid } from '../ui/widgets/data-grid.js';
import { badge, labelledInput, pushButton, summaryLine, toolbar } from '../ui/view-kit.js';

const STATUS_LABEL = { 'not-executed': 'Not executed', completed: 'Completed', failed: 'Failed', cancelled: 'Cancelled' };

/** Search History: past searches with open, run again, delete and clear actions. */
export function createHistoryView(ctx) {
  const { scope, services, options } = ctx;
  let filter = '';

  const openButton = pushButton('Open in Search', { disabled: true });
  const runButton = pushButton('Run Again', { disabled: true });
  const deleteButton = pushButton('Delete', { disabled: true });
  const clearButton = pushButton('Clear History', { disabled: true });
  const search = labelledInput('Filter', 'Search text');
  const summary = summaryLine();
  const bar = toolbar('Search history controls', openButton, runButton, deleteButton, clearButton, search.el);

  const grid = createDataGrid({
    scope,
    ariaLabel: 'Search history',
    getRowId: row => row.id,
    columns: [
      { id: 'time', label: 'Time', value: r => r.time, render: r => formatTimestampShort(r.time, options.get().timezone), width: '24%' },
      { id: 'query', label: 'Search', value: r => r.query, render: r => h('code', { class: 'sentinel-code', text: truncate(r.query.replace(/\s+/g, ' '), 160), title: r.query }) },
      { id: 'range', label: 'Time range', value: r => describeRange(r.rangeSpec, options.get().timezone), width: '24%' },
      { id: 'status', label: 'Result', value: r => r.status, render: r => badge(r.status, STATUS_LABEL[r.status] ?? r.status), width: '16%' }
    ],
    onSelect: row => paintActions(row),
    onActivate: row => openEntry(row, false),
    empty: { title: 'No searches yet' }
  });

  const el = h('div', { class: 'sentinel-view sentinel-history' }, bar, summary, grid.el);

  function paintActions(row) {
    openButton.disabled = runButton.disabled = deleteButton.disabled = !row;
    clearButton.disabled = services.search.history().length === 0;
  }

  function openEntry(row, run) {
    ctx.navigate('search', { query: row.query, rangeSpec: row.rangeSpec, run });
  }

  function refresh() {
    const all = services.search.history();
    const rows = all.filter(r => matchesText(r.query, filter));
    grid.setEmpty(all.length ? { title: 'No searches match the filter', message: 'Clear the filter to see every search.' } : { title: 'No searches yet', message: 'Searches you run appear here, newest first.' });
    grid.setRows(rows);
    summary.textContent = all.length ? `${rows.length} of ${all.length} ${all.length === 1 ? 'search' : 'searches'}` : 'No searches this session.';
    paintActions(grid.getSelected());
  }

  scope.on(search.input, 'input', () => {
    filter = search.input.value;
    refresh();
  });
  scope.on(openButton, 'click', () => {
    const row = grid.getSelected();
    if (row) openEntry(row, false);
  });
  scope.on(runButton, 'click', () => {
    const row = grid.getSelected();
    if (row) openEntry(row, true);
  });
  scope.on(deleteButton, 'click', () => {
    const row = grid.getSelected();
    if (!row) return;
    services.search.removeHistory(row.id);
    ctx.status('Search removed from history.');
    refresh();
    grid.focus();
  });
  scope.on(clearButton, 'click', async () => {
    const confirmed = await ctx.dialogs.confirm({ title: 'Clear History', message: 'Remove every search from the history?', confirmLabel: 'Clear' });
    if (scope.disposed || !confirmed) return;
    services.search.clearHistory();
    ctx.status('Search history cleared.');
    refresh();
  });

  refresh();

  return {
    id: 'history',
    title: 'Search History',
    el,
    activate: refresh,
    refresh,
    clear: () => clearButton.click(),
    focus: () => grid.focus()
  };
}
