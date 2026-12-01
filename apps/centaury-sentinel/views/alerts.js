import { h } from '../core/dom.js';
import { formatCount, formatTimestampShort, matchesText } from '../core/format.js';
import { SEVERITIES, SEVERITY_LABELS, compareSeverity } from '../core/severity.js';
import { createDataGrid } from '../ui/widgets/data-grid.js';
import { createStateBlock } from '../ui/widgets/state-block.js';
import { badge, labelledInput, labelledSelect, pushButton, summaryLine, toolbar } from '../ui/view-kit.js';

const STATE_LABEL = { new: 'New', acknowledged: 'Acknowledged', closed: 'Closed' };

/** Alerts: raised alerts with severity and state filters, a detail pane, and acknowledge/close actions. */
export function createAlertsView(ctx) {
  const { scope, services, options } = ctx;
  const filters = { severity: 'all', state: 'all', text: '' };

  const severity = labelledSelect('Severity', [{ value: 'all', label: 'All' }, ...SEVERITIES.map(s => ({ value: s, label: SEVERITY_LABELS[s] }))], 'all');
  const state = labelledSelect('State', [{ value: 'all', label: 'All' }, ...Object.entries(STATE_LABEL).map(([value, label]) => ({ value, label }))], 'all');
  const search = labelledInput('Filter', 'Title or source');
  const ack = pushButton('Acknowledge', { disabled: true });
  const close = pushButton('Close Alert', { disabled: true });
  const refreshButton = pushButton('Refresh');
  const summary = summaryLine();
  const bar = toolbar('Alert controls', severity.el, state.el, search.el, ack, close, refreshButton);

  const grid = createDataGrid({
    scope,
    ariaLabel: 'Alerts',
    getRowId: row => row.id,
    columns: [
      { id: 'time', label: 'Time', value: r => r.time, render: r => formatTimestampShort(r.time, options.get().timezone), width: '24%' },
      { id: 'severity', label: 'Severity', value: r => r.severity, compare: (a, b) => compareSeverity(a.severity, b.severity), render: r => badge(r.severity, SEVERITY_LABELS[r.severity] ?? r.severity), width: '16%' },
      { id: 'title', label: 'Alert', value: r => r.title },
      { id: 'source', label: 'Source', value: r => r.source, width: '18%' },
      { id: 'state', label: 'State', value: r => r.state, render: r => STATE_LABEL[r.state] ?? r.state, width: '14%' }
    ],
    onSelect: row => {
      paintDetail(row);
      paintActions(row);
    },
    empty: { title: 'No alerts generated' }
  });

  const detailState = createStateBlock({ scope, compact: true });
  const detailBody = h('div', { class: 'sentinel-detail-body', hidden: true });
  const detail = h('section', { class: 'sentinel-detail sunken', 'aria-label': 'Alert details' }, detailBody, detailState.el);
  const el = h('div', { class: 'sentinel-view sentinel-alerts' }, bar, summary, grid.el, detail);

  function paintDetail(row) {
    if (!row) {
      detailBody.hidden = true;
      detailState.show('empty', { title: 'No alert selected', message: 'Select an alert to see its details.' });
      return;
    }
    detailState.hide();
    detailBody.hidden = false;
    detailBody.replaceChildren(
      h('strong', { text: row.title }),
      h('span', { text: `${SEVERITY_LABELS[row.severity] ?? row.severity}, ${STATE_LABEL[row.state] ?? row.state}, from ${row.source}` }),
      h('p', { text: row.description || 'No description provided.' })
    );
  }

  function paintActions(row) {
    ack.disabled = !row || row.state !== 'new';
    close.disabled = !row || row.state === 'closed';
  }

  function refresh() {
    const service = services.alerts;
    const all = service.list();
    const rows = all.filter(r => (filters.severity === 'all' || r.severity === filters.severity) && (filters.state === 'all' || r.state === filters.state) && matchesText(`${r.title} ${r.source}`, filters.text));
    const configured = service.status().state !== 'unconfigured';
    grid.setEmpty(
      all.length
        ? { title: 'No alerts match the filters', message: 'Change or clear the filters to see more alerts.' }
        : { title: 'No alerts generated', message: configured ? 'Nothing has been raised.' : `${service.status().message} Alerts appear once detection rules are running.` }
    );
    grid.setRows(rows);
    const open = all.filter(r => r.state !== 'closed').length;
    summary.textContent = all.length ? `${rows.length} of ${all.length} alerts shown, ${formatCount(open)} not closed` : service.status().message;
    paintActions(grid.getSelected());
    paintDetail(grid.getSelected());
  }

  async function change(next) {
    const row = grid.getSelected();
    if (!row) return;
    const outcome = await services.alerts.setState(row.id, next);
    if (scope.disposed) return;
    if (!outcome.ok) await ctx.dialogs.message({ title: 'Alerts', message: outcome.message, icon: 'error' });
    else ctx.status(next === 'closed' ? 'Alert closed.' : 'Alert acknowledged.');
    refresh();
  }

  scope.on(severity.select, 'change', () => {
    filters.severity = severity.select.value;
    refresh();
  });
  scope.on(state.select, 'change', () => {
    filters.state = state.select.value;
    refresh();
  });
  scope.on(search.input, 'input', () => {
    filters.text = search.input.value;
    refresh();
  });
  scope.on(ack, 'click', () => change('acknowledged'));
  scope.on(close, 'click', () => change('closed'));
  scope.on(refreshButton, 'click', () => {
    refresh();
    ctx.status('Alerts refreshed.');
  });

  paintDetail(null);
  refresh();

  return { id: 'alerts', title: 'Alerts', el, activate: refresh, refresh, focus: () => severity.select.focus() };
}
