import { h } from '../core/dom.js';
import { formatCount, NO_VALUE } from '../core/format.js';
import { Scope } from '../core/lifecycle.js';
import { createValueStore } from '../core/options.js';
import { SEVERITIES } from '../core/severity.js';
import { PRESETS, normalizeRange, resolveRange, sameRange } from '../core/time-range.js';
import { PRODUCT_NAME, createDialogs } from '../ui/dialogs.js';
import { createTabs } from '../ui/widgets/tabs.js';
import { createAlertsView } from '../views/alerts.js';
import { createDataSourcesView } from '../views/datasources.js';
import { createHistoryView } from '../views/history.js';
import { createOverviewView } from '../views/overview.js';
import { createSearchView } from '../views/search.js';
import { createTimelineView } from '../views/timeline.js';

export const APP_ID = 'centaury-sentinel';

/** Navigation order. `create` builds a view the first time it is shown. */
const VIEWS = [
  { id: 'overview', label: 'Overview', create: createOverviewView },
  // menuLabel: upstream menus treat & as a mnemonic marker and drop it, so menus spell it out.
  { id: 'search', label: 'Search & Reporting', menuLabel: 'Search and Reporting', create: createSearchView },
  { id: 'sources', label: 'Data Sources', create: createDataSourcesView },
  { id: 'alerts', label: 'Alerts', create: createAlertsView },
  { id: 'history', label: 'Search History', create: createHistoryView },
  { id: 'timeline', label: 'Incident Timeline', create: createTimelineView }
];

const STATE_TEXT = { unconfigured: 'Not configured', ready: 'Ready', error: 'Error' };

/**
 * Build one CENTAURY SENTINEL window using the Win98 host (`sys`): window manager, menu bar, status bar and dialogs.
 * Everything created here is registered on a Scope, so closing the window releases every listener and subscription.
 *
 * @param {{
 *   sys: any,
 *   services: import('../services/contracts.js').Services & { subscribe(fn: (names: string[]) => void): () => void },
 *   options: ReturnType<typeof import('../core/options.js').createOptionsStore>,
 *   args?: { view?: string, x?: number, y?: number, query?: string, run?: boolean },
 *   onClosed?: () => void
 * }} config
 */
export function createSentinelWindow({ sys, services, options, args = {}, onClosed }) {
  const win = sys.wm.create({ title: PRODUCT_NAME, icon: 'sentinel', width: 760, height: 520, minWidth: 440, minHeight: 320, x: args.x, y: args.y });
  const scope = new Scope();
  const range = createValueStore(normalizeRange(options.get().defaultRange));
  const dialogs = createDialogs({ sys, scope, options, services });
  /** @type {Map<string, any>} */
  const views = new Map();
  /** @type {Map<string, HTMLElement>} */
  const panels = new Map();
  let currentId = 'overview';
  let pendingParams;
  let indicatorToken = 0;

  // Status bar (upstream element, filled with three cells)
  const statusBar = sys.statusBar(win, '');
  const statusMessage = h('span', { class: 'sentinel-status-message', role: 'status', 'aria-live': 'polite', text: 'Ready' });
  const statusView = h('span', { class: 'sentinel-status-cell' });
  const statusZone = h('span', { class: 'sentinel-status-cell' });
  statusBar.classList.add('sentinel-statusbar');
  statusBar.replaceChildren(statusMessage, statusView, statusZone);

  const status = text => {
    statusMessage.textContent = text;
  };
  const copy = async text => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const area = h('textarea', { 'aria-hidden': 'true', style: 'position:fixed;left:-9999px;top:0', value: text });
      win.body.append(area);
      area.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      area.remove();
      return ok;
    }
  };

  // Header
  const chips = {
    search: h('button', { type: 'button', class: 'sentinel-chip', 'data-go': 'search' }),
    sources: h('button', { type: 'button', class: 'sentinel-chip', 'data-go': 'sources' }),
    alerts: h('button', { type: 'button', class: 'sentinel-chip', 'data-go': 'alerts' }),
    events: h('button', { type: 'button', class: 'sentinel-chip', 'data-go': 'search' })
  };
  const header = h(
    'header',
    { class: 'sentinel-header' },
    h(
      'div',
      { class: 'sentinel-brand' },
      h('span', { class: 'sentinel-brand-icon', 'aria-hidden': 'true', innerHTML: sys.icon('sentinel', 32) }),
      h('div', { class: 'sentinel-brand-text' }, h('h2', { class: 'sentinel-brand-name', text: PRODUCT_NAME }), h('span', { class: 'sentinel-brand-sub', text: 'Security event search and monitoring' }))
    ),
    h('div', { class: 'sentinel-indicators', role: 'group', 'aria-label': 'System status' }, chips.search, chips.sources, chips.alerts, chips.events)
  );

  function setChip(chip, label, value, state) {
    chip.dataset.state = state;
    chip.setAttribute('aria-label', `${label}: ${value}. Open.`);
    chip.replaceChildren(h('span', { class: 'sentinel-chip-mark', 'aria-hidden': 'true' }), h('span', { class: 'sentinel-chip-label', text: label }), h('span', { class: 'sentinel-chip-value', text: value }));
  }

  async function paintIndicators() {
    const token = ++indicatorToken;
    const searchStatus = services.search.status();
    setChip(chips.search, 'Search engine', STATE_TEXT[searchStatus.state] ?? searchStatus.state, searchStatus.state);
    const sources = services.dataSources.list();
    setChip(chips.sources, 'Data sources', String(sources.length), sources.some(s => s.state === 'error') ? 'error' : sources.length ? 'ready' : 'unconfigured');
    const counts = services.alerts.counts();
    const open = counts === null ? null : SEVERITIES.reduce((sum, s) => sum + (counts[s] ?? 0), 0);
    setChip(chips.alerts, 'Alerts', open === null ? NO_VALUE : formatCount(open), open === null ? 'unconfigured' : open > 0 ? 'error' : 'ready');
    setChip(chips.events, 'Events', NO_VALUE, services.events.status().state);
    try {
      const total = await services.events.count(resolveRange(range.get()));
      if (scope.disposed || token !== indicatorToken) return;
      setChip(chips.events, 'Events', total === null ? NO_VALUE : formatCount(total), services.events.status().state);
    } catch {
      if (scope.disposed || token !== indicatorToken) return;
      setChip(chips.events, 'Events', NO_VALUE, 'error');
    }
  }

  scope.on(header, 'click', event => {
    const chip = /** @type {HTMLElement} */ (event.target).closest('button[data-go]');
    if (chip) navigate(chip.dataset.go);
  });

  // Navigation and views
  const viewHost = h('div', { class: 'sentinel-views' });
  const tabs = createTabs({
    scope,
    label: 'CENTAURY SENTINEL views',
    tabs: VIEWS.map(v => ({ id: v.id, label: v.label })),
    selected: 'overview',
    orientation: 'vertical',
    idPrefix: 'sentinel-nav',
    className: 'sentinel-nav',
    onSelect: id => showView(id, pendingParams)
  });
  const body = h('div', { class: 'sentinel-body' }, tabs.el, viewHost);
  const root = h('div', { class: 'sentinel' }, header, body);
  root.dataset.density = options.get().density;

  function ctxFor(viewScope) {
    return { sys, win, scope: viewScope, services, options, range, dialogs, navigate, status, copy };
  }

  function ensureView(id) {
    if (views.has(id)) return views.get(id);
    const def = VIEWS.find(v => v.id === id);
    const view = def.create(ctxFor(scope.child()));
    const panel = h('div', { class: 'sentinel-view-panel', role: 'tabpanel', id: tabs.panelId(id), 'aria-labelledby': tabs.tabId(id), hidden: true }, view.el);
    viewHost.append(panel);
    views.set(id, view);
    panels.set(id, panel);
    return view;
  }

  function showView(id, params) {
    const view = ensureView(id);
    currentId = id;
    for (const [name, panel] of panels) panel.hidden = name !== id;
    statusView.textContent = VIEWS.find(v => v.id === id).label;
    view.activate?.(params);
    status('Ready');
  }

  function navigate(id, params) {
    if (!VIEWS.some(v => v.id === id)) return;
    if (tabs.selected() !== id) {
      pendingParams = params;
      tabs.select(id);
      pendingParams = undefined;
    } else showView(id, params);
  }

  function paintStatusZone() {
    const o = options.get();
    statusZone.textContent = o.timezone === 'utc' ? 'Time: UTC' : 'Time: local';
    root.dataset.density = o.density;
    statusBar.hidden = !o.showStatusBar;
  }

  // Menu bar
  const rangeItems = () => [
    ...PRESETS.map(p => ({ label: p.label, checked: () => sameRange(range.get(), { preset: p.id }), action: () => range.set({ preset: p.id }) })),
    { type: 'separator' },
    {
      label: 'Custom Range...',
      checked: () => normalizeRange(range.get()).preset === 'custom',
      action: async () => {
        const current = normalizeRange(range.get());
        const result = await dialogs.customRange(current.preset === 'custom' ? current : undefined);
        if (result && !scope.disposed) range.set(result);
      }
    }
  ];
  const viewItem = v => ({ label: v.menuLabel ?? v.label, checked: () => currentId === v.id, action: () => navigate(v.id) });
  const optionToggle = (label, key) => ({ label, checked: () => options.get()[key], action: () => options.set({ [key]: !options.get()[key] }) });
  const searchView = () => ensureView('search');

  sys.menuBar(win, [
    {
      label: 'File',
      items: () => [
        {
          label: 'New Search',
          action: () => {
            navigate('search');
            searchView().newSearch();
          }
        },
        {
          label: 'Export Results...',
          disabled: () => !views.get('search')?.hasResults(),
          action: () => {
            const csv = views.get('search')?.exportResults();
            if (csv) sys.download(csv, 'search-results.csv', 'text/csv');
          }
        },
        { type: 'separator' },
        { label: 'Exit', action: () => win.close() }
      ]
    },
    {
      label: 'View',
      items: () => [
        ...VIEWS.map(viewItem),
        { type: 'separator' },
        optionToggle('Field Sidebar', 'showFieldSidebar'),
        optionToggle('Event Details', 'showInspector'),
        optionToggle('Status Bar', 'showStatusBar'),
        { type: 'separator' },
        { label: 'Refresh', shortcut: 'F5', action: refreshCurrent }
      ]
    },
    {
      label: 'Search',
      items: () => [
        {
          label: 'Run Search',
          shortcut: 'Ctrl+Enter',
          action: () => {
            navigate('search');
            searchView().run();
          }
        },
        {
          label: 'Clear Search',
          action: () => {
            navigate('search');
            searchView().newSearch();
          }
        },
        { label: 'Time Range', items: rangeItems },
        { type: 'separator' },
        {
          label: 'Clear Search History...',
          disabled: () => services.search.history().length === 0,
          action: () => {
            navigate('history');
            ensureView('history').clear();
          }
        }
      ]
    },
    {
      label: 'Tools',
      items: () => [
        {
          label: 'Add Data Source...',
          action: () => {
            navigate('sources');
            return dialogs.addDataSource().then(added => {
              if (added && !scope.disposed) views.get('sources')?.refresh();
            });
          }
        },
        { type: 'separator' },
        { label: 'Options...', action: () => dialogs.preferences() }
      ]
    },
    {
      label: 'Help',
      items: () => [{ label: 'Keyboard Shortcuts', action: () => dialogs.shortcuts() }, { type: 'separator' }, { label: `About ${PRODUCT_NAME}`, action: () => dialogs.about() }]
    }
  ]);

  win.body.append(root);

  function refreshCurrent() {
    views.get(currentId)?.refresh?.();
    paintIndicators();
    status('Refreshed.');
  }

  // Keyboard: F5 refreshes, Ctrl+Enter runs a search from anywhere in the window
  scope.on(win.el, 'keydown', event => {
    if (event.defaultPrevented) return;
    if (event.key === 'F5') {
      event.preventDefault();
      refreshCurrent();
    } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && currentId === 'search') {
      event.preventDefault();
      views.get('search')?.run();
    }
  });

  // Reactions
  scope.add(
    services.subscribe(() => {
      for (const view of views.values()) view.refresh?.();
      paintIndicators();
    })
  );
  scope.add(range.subscribe(() => paintIndicators()));
  scope.add(options.subscribe(paintStatusZone));

  paintStatusZone();
  paintIndicators();
  showView('overview');
  if (args.view && VIEWS.some(v => v.id === args.view) && args.view !== 'overview') navigate(args.view, { query: args.query, run: args.run });

  win.addCleanup(() => {
    scope.dispose();
    views.clear();
    panels.clear();
    onClosed?.();
  });

  return { win, navigate, scope, get currentView() { return currentId; }, view: id => views.get(id) ?? null };
}
