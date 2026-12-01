import { h } from '../core/dom.js';
import { formatCount, formatTimestampShort } from '../core/format.js';
import { describeRange, resolveRange } from '../core/time-range.js';
import { createChart } from '../ui/widgets/chart.js';
import { createDataGrid } from '../ui/widgets/data-grid.js';
import { createEventInspector } from '../ui/widgets/event-inspector.js';
import { createEventTable } from '../ui/widgets/event-table.js';
import { createFieldSidebar } from '../ui/widgets/field-sidebar.js';
import { createSearchEditor } from '../ui/widgets/search-editor.js';
import { createStateBlock } from '../ui/widgets/state-block.js';
import { createTabs } from '../ui/widgets/tabs.js';
import { createTimeRangePicker } from '../ui/widgets/time-range-picker.js';
import { pushButton, summaryLine } from '../ui/view-kit.js';

const RESULT_TABS = [
  { id: 'events', label: 'Events' },
  { id: 'statistics', label: 'Statistics' },
  { id: 'visualization', label: 'Visualization' }
];

/** Search & Reporting workspace: editor, time range, results tabs, field sidebar, event table and inspector. */
export function createSearchView(ctx) {
  const { scope, services, options } = ctx;
  let runToken = 0;
  /** @type {AbortController | null} */
  let abort = null;
  let page = 1;
  /** @type {null | { query: string, rangeSpec: any }} */
  let lastRun = null;
  /** @type {Set<string>} */
  const selectedFields = new Set();
  let lastOutcome = null;

  const editor = createSearchEditor({ scope, onRun: () => run(1), onStop: () => abort?.abort() });
  const picker = createTimeRangePicker({ scope, store: ctx.range, options, dialogs: ctx.dialogs });
  const summary = summaryLine();
  const fieldsToggle = pushButton('Fields', { 'aria-pressed': String(options.get().showFieldSidebar), title: 'Show or hide the field sidebar' });
  const inspectorToggle = pushButton('Details', { 'aria-pressed': String(options.get().showInspector), title: 'Show or hide the event inspector' });

  const head = h('div', { class: 'sentinel-search-head' }, editor.el, h('div', { class: 'sentinel-search-options' }, picker.el, h('span', { class: 'sentinel-toggles' }, fieldsToggle, inspectorToggle)));

  // Results
  const tabs = createTabs({ scope, label: 'Search results', tabs: RESULT_TABS, selected: 'events', idPrefix: 'sentinel-results', className: 'sentinel-result-tabs', onSelect: id => showTab(id) });

  const sidebar = createFieldSidebar({
    scope,
    onToggleField: (name, on) => {
      if (on) selectedFields.add(name);
      else selectedFields.delete(name);
      table.setSelectedFields([...selectedFields]);
    },
    onAddFilter: (name, value) => {
      editor.insert(`${name}="${value.replace(/"/g, '\\"')}"`);
      editor.focus();
      ctx.status(`Added ${name} to the search. Run the search to apply it.`);
    }
  });
  const inspector = createEventInspector({
    scope,
    options,
    onClose: () => options.set({ showInspector: false }),
    copy: ctx.copy
  });
  const table = createEventTable({
    scope,
    options,
    onSelect: event => inspector.show(event),
    onPage: next => run(next),
    onPageSize: size => {
      options.set({ pageSize: size });
      if (lastRun) run(1);
    }
  });
  const eventsPanel = h('div', { class: 'sentinel-events-layout', role: 'tabpanel', id: tabs.panelId('events'), 'aria-labelledby': tabs.tabId('events') }, sidebar.el, table.el, inspector.el);

  const statsGrid = createDataGrid({ scope, ariaLabel: 'Statistics', columns: [], getRowId: (_row, index) => String(index), empty: { title: 'No statistics', message: 'Run a search that produces a table.' } });
  const statsPanel = h('div', { class: 'sentinel-tab-panel', role: 'tabpanel', id: tabs.panelId('statistics'), 'aria-labelledby': tabs.tabId('statistics'), hidden: true }, statsGrid.el);

  const chart = createChart({ scope, kind: 'column', label: 'Search visualization', emptyTitle: 'Nothing to visualize', emptyMessage: 'Run a search that produces a table.' });
  const chartKind = h('select', { class: 'sentinel-select', id: 'sentinel-chart-kind' }, h('option', { value: 'column', text: 'Column chart' }), h('option', { value: 'bar', text: 'Bar chart' }));
  const vizPanel = h(
    'div',
    { class: 'sentinel-tab-panel', role: 'tabpanel', id: tabs.panelId('visualization'), 'aria-labelledby': tabs.tabId('visualization'), hidden: true },
    h('div', { class: 'sentinel-toolbar' }, h('span', { class: 'sentinel-labelled' }, h('label', { for: 'sentinel-chart-kind', text: 'Chart type' }), chartKind)),
    chart.el
  );

  const results = h('div', { class: 'sentinel-results' }, h('div', { class: 'sentinel-results-bar' }, tabs.el, summary), eventsPanel, statsPanel, vizPanel);
  const el = h('div', { class: 'sentinel-view sentinel-search' }, head, results);

  const panels = { events: eventsPanel, statistics: statsPanel, visualization: vizPanel };

  function showTab(id) {
    for (const [name, panel] of Object.entries(panels)) panel.hidden = name !== id;
  }

  function applyLayout() {
    const o = options.get();
    eventsPanel.dataset.sidebar = o.showFieldSidebar ? 'on' : 'off';
    eventsPanel.dataset.inspector = o.showInspector ? 'on' : 'off';
    fieldsToggle.setAttribute('aria-pressed', String(o.showFieldSidebar));
    inspectorToggle.setAttribute('aria-pressed', String(o.showInspector));
    el.dataset.density = o.density;
  }

  function resetResults(title, message) {
    page = 1;
    lastOutcome = null;
    table.reset({ title, message });
    table.clearSelection();
    inspector.show(null);
    sidebar.clear();
    statsGrid.setColumns([]);
    statsGrid.setRows([]);
    statsGrid.setEmpty({ title: 'No statistics', message: message ?? 'Run a search that produces a table.' });
    chart.setData([], { emptyTitle: 'Nothing to visualize', emptyMessage: message ?? 'Run a search that produces a table.' });
    tabs.setBadge('events', '');
    tabs.setBadge('statistics', '');
  }

  function applyOutcome(outcome, request) {
    lastOutcome = outcome;
    page = request.page;
    selectedFields.forEach(name => {
      if (!outcome.fields.some(f => f.name === name)) selectedFields.delete(name);
    });
    table.setSelectedFields([...selectedFields]);
    table.setResults({ events: outcome.events, total: outcome.total, page: request.page, pageSize: request.pageSize });
    sidebar.setFields(outcome.fields, selectedFields);
    inspector.show(null);
    tabs.setBadge('events', formatCount(outcome.total));
    const stats = outcome.statistics;
    if (stats && stats.columns.length) {
      statsGrid.setColumns(stats.columns.map((label, i) => ({ id: `c${i}`, label, value: row => row[i] ?? null })));
      statsGrid.setRows(stats.rows);
      tabs.setBadge('statistics', formatCount(stats.rows.length));
      paintChart();
    } else {
      statsGrid.setColumns([]);
      statsGrid.setRows([]);
      statsGrid.setEmpty({ title: 'No statistics', message: 'This search did not return a table.' });
      chart.setData([], { emptyTitle: 'Nothing to visualize', emptyMessage: 'This search did not return a table.' });
      tabs.setBadge('statistics', '');
    }
    summary.textContent = `${formatCount(outcome.total)} ${outcome.total === 1 ? 'event' : 'events'}, ${describeRange(request.rangeSpec, options.get().timezone)}`;
  }

  function paintChart() {
    const stats = lastOutcome?.statistics;
    if (!stats || stats.columns.length < 2) {
      chart.setData([], { emptyTitle: 'Nothing to visualize', emptyMessage: 'A chart needs a label column and a number column.' });
      return;
    }
    const points = stats.rows.map(row => ({ label: String(row[0]), value: Number(row[1]) })).filter(p => Number.isFinite(p.value));
    chart.setData(points, { kind: chartKind.value, emptyTitle: 'Nothing to visualize', emptyMessage: 'The second column has no numbers.' });
  }

  /** Run the current search. `nextPage` is 1 for a new search. */
  async function run(nextPage = 1) {
    const query = editor.getValue().trim();
    if (!query) {
      editor.setError('Enter a search before running it.');
      editor.focus();
      ctx.status('Enter a search before running it.');
      return;
    }
    abort?.abort();
    const controller = new AbortController();
    abort = controller;
    const token = ++runToken;
    const rangeSpec = ctx.range.get();
    const request = { query, rangeSpec, range: resolveRange(rangeSpec), page: nextPage, pageSize: options.get().pageSize, signal: controller.signal };
    lastRun = { query, rangeSpec };
    editor.setBusy(true);
    editor.setError(null);
    table.setMode('loading', { title: 'Running search' });
    sidebar.setMode('loading', { title: 'Loading fields' });
    summary.textContent = 'Running...';
    ctx.status('Running search...');

    let outcome;
    try {
      outcome = await services.search.run(request);
    } catch (error) {
      outcome = { ok: false, code: controller.signal.aborted ? 'cancelled' : 'error', message: error instanceof Error ? error.message : 'The search failed.' };
    }
    if (scope.disposed || token !== runToken) return;
    editor.setBusy(false);
    abort = null;

    if (outcome.ok) {
      applyOutcome(outcome, request);
      ctx.status(`Search finished: ${formatCount(outcome.total)} ${outcome.total === 1 ? 'event' : 'events'}.`);
      return;
    }
    if (outcome.code === 'cancelled' || controller.signal.aborted) {
      resetResults('Search stopped', 'The search was stopped before it finished.');
      summary.textContent = 'Search stopped.';
      ctx.status('Search stopped.');
      return;
    }
    if (outcome.code === 'engine-unavailable') {
      resetResults('Search engine not configured', 'The search was recorded in Search History but not executed.');
      summary.textContent = 'Search not executed.';
      ctx.status('Search engine not configured.');
      return;
    }
    resetResults('Search failed', outcome.message);
    table.setMode('error', { title: 'Search failed', message: outcome.message });
    sidebar.clear();
    summary.textContent = 'Search failed.';
    ctx.status(`Search failed: ${outcome.message}`);
  }

  function initialState() {
    const engine = services.search.status();
    resetResults('No search has been run', engine.state === 'ready' ? 'Enter a search above and select Run Search.' : `${engine.message} Searches are recorded in Search History but not executed.`);
    summary.textContent = engine.state === 'ready' ? 'No search has been run.' : engine.message;
  }

  scope.on(fieldsToggle, 'click', () => options.set({ showFieldSidebar: !options.get().showFieldSidebar }));
  scope.on(inspectorToggle, 'click', () => options.set({ showInspector: !options.get().showInspector }));
  scope.on(chartKind, 'change', paintChart);
  scope.add(options.subscribe(applyLayout));
  applyLayout();
  showTab('events');
  initialState();

  return {
    id: 'search',
    title: 'Search & Reporting',
    el,
    /** @param {{ query?: string, rangeSpec?: any, run?: boolean } | undefined} params */
    activate(params) {
      if (params?.rangeSpec) ctx.range.set(params.rangeSpec);
      if (typeof params?.query === 'string') editor.setValue(params.query);
      if (params?.run) run(1);
    },
    refresh() {
      if (!lastRun) initialState();
    },
    newSearch() {
      abort?.abort();
      runToken += 1;
      editor.setBusy(false);
      editor.setValue('');
      lastRun = null;
      initialState();
      editor.focus();
    },
    run: () => run(1),
    hasResults: () => !!lastOutcome,
    focus: () => editor.focus(),
    exportResults() {
      if (!lastOutcome) return null;
      const zone = options.get().timezone;
      const header = ['time', 'host', 'source', 'sourcetype', 'raw'];
      const quote = value => `"${String(value ?? '').replace(/"/g, '""')}"`;
      const lines = [header.join(','), ...lastOutcome.events.map(e => [formatTimestampShort(e.time, zone), e.host, e.source, e.sourcetype, e.raw].map(quote).join(','))];
      return lines.join('\r\n');
    }
  };
}
