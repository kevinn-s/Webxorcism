import { h } from '../core/dom.js';
import { formatTimestamp, formatTimestampShort } from '../core/format.js';
import { SEVERITIES, SEVERITY_LABELS } from '../core/severity.js';
import { GROUPINGS, groupEntries } from '../core/timeline.js';
import { createStateBlock } from '../ui/widgets/state-block.js';
import { badge, labelledSelect, pushButton, summaryLine, toolbar } from '../ui/view-kit.js';

const KIND_LABEL = { event: 'Event', alert: 'Alert', note: 'Note' };

/** Incident Timeline: one incident's entries in time order, with grouping, ordering and severity controls. */
export function createTimelineView(ctx) {
  const { scope, services, options } = ctx;
  let generation = 0;
  let incidentId = '';
  /** @type {import('../services/contracts.js').TimelineEntry[]} */
  let entries = [];

  const incident = labelledSelect('Incident', [{ value: '', label: 'No incidents' }], '');
  const grouping = labelledSelect('Group by', GROUPINGS.map(g => ({ value: g.id, label: g.label })), 'none');
  const order = labelledSelect('Order', [{ value: 'asc', label: 'Oldest first' }, { value: 'desc', label: 'Newest first' }], 'asc');
  const minSeverity = labelledSelect('Severity', [{ value: 'all', label: 'All' }, ...SEVERITIES.map(s => ({ value: s, label: `${SEVERITY_LABELS[s]} or higher` }))], 'all');
  const expandButton = pushButton('Expand All');
  const collapseButton = pushButton('Collapse All');
  const refreshButton = pushButton('Refresh');
  const summary = summaryLine();
  const bar = toolbar('Timeline controls', incident.el, grouping.el, order.el, minSeverity.el, expandButton, collapseButton, refreshButton);

  const list = h('div', { class: 'sentinel-timeline', hidden: true });
  const state = createStateBlock({ scope, compact: true });
  const frame = h('div', { class: 'sentinel-timeline-frame sunken' }, list, state.el);
  const el = h('div', { class: 'sentinel-view sentinel-timeline-view' }, bar, summary, frame);

  const controls = [grouping.select, order.select, minSeverity.select, expandButton, collapseButton];
  const setControls = enabled => controls.forEach(c => (c.disabled = !enabled));

  function paintIncidents() {
    const incidents = services.timeline.incidents();
    incident.select.replaceChildren(...(incidents.length ? incidents.map(i => h('option', { value: i.id, text: i.title })) : [h('option', { value: '', text: 'No incidents' })]));
    if (!incidents.some(i => i.id === incidentId)) incidentId = incidents[0]?.id ?? '';
    incident.select.value = incidentId;
    incident.select.disabled = incidents.length === 0;
    return incidents;
  }

  function paintEntries() {
    const zone = options.get().timezone;
    const groups = groupEntries(entries, { groupBy: grouping.select.value, order: order.select.value, minSeverity: minSeverity.select.value, zone });
    const shown = groups.reduce((n, g) => n + g.items.length, 0);
    if (!shown) {
      list.hidden = true;
      list.replaceChildren();
      state.show('empty', entries.length ? { title: 'No entries match the filters', message: 'Lower the severity filter to see more entries.' } : { title: 'This incident has no entries' });
      summary.textContent = entries.length ? `0 of ${entries.length} entries shown` : 'No entries.';
      return;
    }
    state.hide();
    list.hidden = false;
    list.replaceChildren(
      ...groups.map(group =>
        h(
          'section',
          { class: 'sentinel-timeline-group' },
          grouping.select.value === 'none' ? null : h('h4', { class: 'sentinel-timeline-heading', text: group.label }),
          h(
            'ol',
            { class: 'sentinel-timeline-list' },
            ...group.items.map(entry =>
              h(
                'li',
                { class: 'sentinel-timeline-entry', 'data-kind': entry.kind },
                h('time', { datetime: Number.isFinite(entry.time) ? new Date(entry.time).toISOString() : null, text: formatTimestamp(entry.time, zone) }),
                h('span', { class: 'sentinel-kind', text: KIND_LABEL[entry.kind] ?? entry.kind }),
                entry.severity ? badge(entry.severity, SEVERITY_LABELS[entry.severity] ?? entry.severity) : null,
                h('strong', { class: 'sentinel-timeline-title', text: entry.title }),
                entry.detail || entry.source ? h('details', {}, h('summary', { text: 'Details' }), h('p', { text: entry.detail || 'No detail recorded.' }), entry.source ? h('p', { class: 'sentinel-timeline-source', text: `Source: ${entry.source}` }) : null) : null
              )
            )
          )
        )
      )
    );
    summary.textContent = `${shown} of ${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}`;
  }

  async function refresh() {
    const token = ++generation;
    const incidents = paintIncidents();
    if (!incidents.length) {
      entries = [];
      list.hidden = true;
      setControls(false);
      const status = services.timeline.status();
      state.show('empty', { title: 'No incidents available', message: status.state === 'unconfigured' ? `${status.message} Incidents appear once correlation is running.` : 'Nothing has been recorded.' });
      summary.textContent = status.message;
      return;
    }
    setControls(true);
    const selected = incidents.find(i => i.id === incidentId);
    state.show('loading', { title: 'Loading timeline' });
    list.hidden = true;
    try {
      const loaded = await services.timeline.entries(incidentId);
      if (scope.disposed || token !== generation) return;
      entries = Array.isArray(loaded) ? loaded : [];
      paintEntries();
      if (selected) ctx.status(`Timeline: ${selected.title}, started ${formatTimestampShort(selected.start, options.get().timezone)}.`);
    } catch (error) {
      if (scope.disposed || token !== generation) return;
      entries = [];
      state.show('error', { title: 'Could not load the timeline', message: error instanceof Error ? error.message : 'The timeline service failed.' });
      summary.textContent = 'Timeline failed to load.';
    }
  }

  const setOpen = open => list.querySelectorAll('details').forEach(d => (d.open = open));

  scope.on(incident.select, 'change', () => {
    incidentId = incident.select.value;
    refresh();
  });
  for (const select of [grouping.select, order.select, minSeverity.select]) scope.on(select, 'change', paintEntries);
  scope.on(expandButton, 'click', () => setOpen(true));
  scope.on(collapseButton, 'click', () => setOpen(false));
  scope.on(refreshButton, 'click', () => {
    refresh();
    ctx.status('Timeline refreshed.');
  });

  refresh();

  return { id: 'timeline', title: 'Incident Timeline', el, activate: refresh, refresh, focus: () => incident.select.focus() };
}
