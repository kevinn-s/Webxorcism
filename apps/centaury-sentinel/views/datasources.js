import { h } from '../core/dom.js';
import { formatCount, formatTimestampShort, matchesText, NO_VALUE } from '../core/format.js';
import { createDataGrid } from '../ui/widgets/data-grid.js';
import { badge, labelledInput, pushButton, summaryLine, toolbar } from '../ui/view-kit.js';

const STATE_LABEL = { active: 'Active', idle: 'Idle', error: 'Error', disabled: 'Disabled' };

/** Data Sources: what is configured to send events, with add, remove and filter controls. */
export function createDataSourcesView(ctx) {
  const { scope, services, options } = ctx;
  let filter = '';

  const addButton = pushButton('Add Data Source...');
  const removeButton = pushButton('Remove', { disabled: true });
  const refreshButton = pushButton('Refresh');
  const search = labelledInput('Filter', 'Name or type');
  const summary = summaryLine();
  const bar = toolbar('Data source controls', addButton, removeButton, refreshButton, search.el);

  const grid = createDataGrid({
    scope,
    ariaLabel: 'Data sources',
    getRowId: row => row.id,
    columns: [
      { id: 'name', label: 'Name', value: r => r.name, width: '30%' },
      { id: 'type', label: 'Type', value: r => r.type, width: '20%' },
      { id: 'state', label: 'State', value: r => r.state, render: r => badge(r.state, STATE_LABEL[r.state] ?? r.state), width: '15%' },
      { id: 'events', label: 'Events', value: r => r.eventCount, render: r => formatCount(r.eventCount), align: 'right', width: '12%' },
      { id: 'last', label: 'Last event', value: r => r.lastEvent, render: r => (r.lastEvent === null ? NO_VALUE : formatTimestampShort(r.lastEvent, options.get().timezone)), width: '23%' }
    ],
    onSelect: row => {
      removeButton.disabled = !row;
    },
    empty: { title: 'No data sources configured' }
  });

  const el = h('div', { class: 'sentinel-view sentinel-sources' }, bar, summary, grid.el);

  function refresh() {
    const service = services.dataSources;
    const all = service.list();
    const rows = all.filter(r => matchesText(`${r.name} ${r.type} ${r.detail}`, filter));
    const configured = service.status().state !== 'unconfigured';
    grid.setEmpty(
      all.length
        ? { title: 'No data sources match the filter', message: 'Clear the filter to see every data source.' }
        : { title: 'No data sources configured', message: configured ? 'Add a data source to start collecting events.' : `${service.status().message} Sources cannot be added until it is connected.` }
    );
    grid.setRows(rows);
    summary.textContent = all.length ? `${rows.length} of ${all.length} data ${all.length === 1 ? 'source' : 'sources'}` : service.status().message;
  }

  scope.on(search.input, 'input', () => {
    filter = search.input.value;
    refresh();
  });
  scope.on(refreshButton, 'click', () => {
    refresh();
    ctx.status('Data sources refreshed.');
  });
  scope.on(addButton, 'click', async () => {
    const added = await ctx.dialogs.addDataSource();
    if (scope.disposed) return;
    if (added) {
      refresh();
      ctx.status('Data source added.');
    }
  });
  scope.on(removeButton, 'click', async () => {
    const row = grid.getSelected();
    if (!row) return;
    const confirmed = await ctx.dialogs.confirm({ title: 'Remove Data Source', message: `Remove the data source "${row.name}"?`, confirmLabel: 'Remove' });
    if (scope.disposed || !confirmed) return;
    const outcome = await services.dataSources.remove(row.id);
    if (scope.disposed) return;
    if (!outcome.ok) await ctx.dialogs.message({ title: 'Remove Data Source', message: outcome.message, icon: 'error' });
    else ctx.status('Data source removed.');
    refresh();
  });

  refresh();

  return { id: 'sources', title: 'Data Sources', el, activate: refresh, refresh, focus: () => grid.focus() };
}
