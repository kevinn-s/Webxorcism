import { h } from '../core/dom.js';
import { formatCount, formatTimestampShort } from '../core/format.js';
import { SEVERITIES, SEVERITY_LABELS } from '../core/severity.js';
import { resolveRange } from '../core/time-range.js';
import { SERVICE_LABELS, SERVICE_NAMES } from '../services/contracts.js';
import { createChart } from '../ui/widgets/chart.js';
import { createMetric } from '../ui/widgets/metric.js';
import { createPanel } from '../ui/widgets/panel.js';
import { createTimeRangePicker } from '../ui/widgets/time-range-picker.js';
import { pushButton, toolbar } from '../ui/view-kit.js';

const STATE_TEXT = { unconfigured: 'Not configured', ready: 'Ready', error: 'Error' };

/** Overview dashboard: headline numbers, charts, getting-started steps and service status. */
export function createOverviewView(ctx) {
  const { scope, services, options } = ctx;
  let generation = 0;

  const metrics = {
    events: createMetric({ label: 'Events' }),
    sources: createMetric({ label: 'Data sources' }),
    alerts: createMetric({ label: 'Open alerts' }),
    searches: createMetric({ label: 'Searches this session' })
  };

  const picker = createTimeRangePicker({ scope, store: ctx.range, options, dialogs: ctx.dialogs });
  const refreshButton = pushButton('Refresh');
  const bar = toolbar('Overview controls', picker.el, refreshButton);

  /** Panel with its collapsed state remembered in the options. */
  const panel = (id, title) =>
    createPanel({
      scope,
      id: `overview-${id}`,
      title,
      collapsed: options.get().collapsed[`overview-${id}`] === true,
      onToggle: collapsed => options.set({ collapsed: { ...options.get().collapsed, [`overview-${id}`]: collapsed } })
    });

  const timePanel = panel('time', 'Events over time');
  const timeChart = createChart({ scope, kind: 'column', label: 'Events over time', emptyTitle: 'No events to chart' });
  timePanel.body.append(timeChart.el);

  const sourcesPanel = panel('sources', 'Top sources');
  const sourcesChart = createChart({ scope, kind: 'bar', label: 'Top sources', emptyTitle: 'No sources to rank' });
  sourcesPanel.body.append(sourcesChart.el);

  const severityPanel = panel('severity', 'Alerts by severity');
  const severityChart = createChart({ scope, kind: 'bar', label: 'Alerts by severity', emptyTitle: 'No alerts generated' });
  severityPanel.body.append(severityChart.el);

  const stepsPanel = panel('steps', 'Getting started');
  const step = (label, view, text) => h('li', {}, h('button', { type: 'button', class: 'sentinel-link', 'data-view': view, text: label }), h('span', { text: ` ${text}` }));
  stepsPanel.body.append(
    h(
      'ol',
      { class: 'sentinel-steps' },
      step('Add a data source', 'sources', 'to choose where events come from.'),
      step('Run a search', 'search', 'to look through collected events.'),
      step('Review alerts', 'alerts', 'raised by detection rules.'),
      step('Open an incident timeline', 'timeline', 'to follow one incident in order.')
    )
  );
  scope.on(stepsPanel.body, 'click', event => {
    const target = /** @type {HTMLElement} */ (event.target).closest('button[data-view]');
    if (target) ctx.navigate(target.dataset.view);
  });

  const statusPanel = panel('status', 'System status');
  const statusBody = h('tbody');
  statusPanel.body.append(
    h(
      'table',
      { class: 'sentinel-kv sentinel-status-table' },
      h('caption', { class: 'sentinel-sr', text: 'Service status' }),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'Service' }), h('th', { scope: 'col', text: 'State' }), h('th', { scope: 'col', text: 'Details' }))),
      statusBody
    )
  );

  const el = h(
    'div',
    { class: 'sentinel-view sentinel-overview' },
    bar,
    h('div', { class: 'sentinel-metrics' }, metrics.events.el, metrics.sources.el, metrics.alerts.el, metrics.searches.el),
    timePanel.el,
    h('div', { class: 'sentinel-columns-2' }, sourcesPanel.el, severityPanel.el),
    h('div', { class: 'sentinel-columns-2' }, stepsPanel.el, statusPanel.el)
  );

  function paintStatus() {
    statusBody.replaceChildren(
      ...SERVICE_NAMES.map(name => {
        const status = services[name].status();
        return h('tr', {}, h('th', { scope: 'row', text: SERVICE_LABELS[name] }), h('td', { text: STATE_TEXT[status.state] ?? status.state }), h('td', { text: status.message }));
      })
    );
  }

  function paintLocal() {
    const sources = services.dataSources.list();
    const active = sources.filter(s => s.state === 'active').length;
    metrics.sources.setValue(formatCount(sources.length), sources.length ? `${formatCount(active)} active` : 'No data sources configured.');
    const searches = services.search.history().length;
    metrics.searches.setValue(formatCount(searches), services.search.status().state === 'ready' ? 'Run from this window.' : searches ? 'Recorded, not executed.' : 'No searches yet.');
    const counts = services.alerts.counts();
    if (counts === null) {
      metrics.alerts.setValue(null, services.alerts.status().message);
      severityChart.setData([], { emptyTitle: 'No alerts generated', emptyMessage: services.alerts.status().message });
    } else {
      const total = SEVERITIES.reduce((sum, s) => sum + (counts[s] ?? 0), 0);
      metrics.alerts.setValue(formatCount(total), total ? 'Not closed.' : 'No alerts generated.');
      severityChart.setData(
        SEVERITIES.map(s => ({ label: SEVERITY_LABELS[s], value: counts[s] ?? 0 })).filter(p => p.value > 0),
        { emptyTitle: 'No alerts generated', emptyMessage: 'Nothing has been raised.' }
      );
    }
    paintStatus();
  }

  async function refresh() {
    const token = ++generation;
    paintLocal();
    const zone = options.get().timezone;
    const range = resolveRange(ctx.range.get());
    timeChart.setState('loading', { title: 'Loading' });
    sourcesChart.setState('loading', { title: 'Loading' });
    metrics.events.setValue(null, 'Loading...');
    try {
      const [count, histogram, top] = await Promise.all([services.events.count(range), services.events.histogram(range, 24), services.events.topValues('source', range, 5)]);
      if (scope.disposed || token !== generation) return;
      const note = services.events.status().state === 'unconfigured' ? services.events.status().message : 'In the selected time range.';
      metrics.events.setValue(count === null ? null : formatCount(count), note);
      timeChart.setData(
        histogram.map(b => ({ label: formatTimestampShort(b.time, zone), value: b.count })),
        { emptyTitle: 'No events to chart', emptyMessage: note }
      );
      sourcesChart.setData(
        top.map(t => ({ label: t.value, value: t.count })),
        { emptyTitle: 'No sources to rank', emptyMessage: note }
      );
    } catch (error) {
      if (scope.disposed || token !== generation) return;
      const message = error instanceof Error ? error.message : 'The event store failed.';
      metrics.events.setValue(null, 'Error');
      timeChart.setState('error', { title: 'Could not load events', message });
      sourcesChart.setState('error', { title: 'Could not load sources', message });
    }
  }

  scope.on(refreshButton, 'click', () => {
    refresh();
    ctx.status('Overview refreshed.');
  });
  scope.add(ctx.range.subscribe(() => refresh()));
  let paintedZone = options.get().timezone;
  scope.add(
    options.subscribe(next => {
      if (next.timezone === paintedZone) return;
      paintedZone = next.timezone;
      refresh();
    })
  );

  return {
    id: 'overview',
    title: 'Overview',
    el,
    activate: () => refresh(),
    refresh,
    focus: () => picker.select.focus()
  };
}
