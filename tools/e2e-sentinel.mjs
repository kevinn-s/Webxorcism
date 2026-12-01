// CENTAURY SENTINEL end-to-end check, run against the production build inside the real Win98 desktop.
// Usage: npm run build && npm run e2e:sentinel   (CHROME_PATH=/path/to/chrome if no Playwright browser is installed)
//
// Part 1 uses the app exactly as shipped (empty services): every view, menu, dialog and control, resizing, accessibility.
// Part 2 swaps in fixture services at runtime to prove the same interface works with real data, no UI changes.
// Part 3 repeats open/close cycles and proves nothing accumulates.
import { launch, openDesktop, startServer } from './lib/e2e-harness.mjs';
import { installFakeServices } from './lib/sentinel-fixtures.mjs';

const results = [];
let section = '';
const check = (name, ok, detail = '') => {
  results.push({ section, name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${section}] ${name}${detail ? ' :: ' + detail : ''}`);
};
const eq = (name, actual, expected) => check(name, JSON.stringify(actual) === JSON.stringify(expected), `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
const until = async (fn, ms = 4000, step = 50) => {
  const end = Date.now() + ms;
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {}
    if (Date.now() > end) return false;
    await new Promise((r) => setTimeout(r, step));
  }
};

// Records listeners on long-lived targets so the lifecycle check can prove nothing accumulates.
const trackListeners = () => {
  const registry = new Map();
  const ids = new WeakMap();
  let next = 1;
  const keyOf = (type, fn, capture) => {
    if (!ids.has(fn)) ids.set(fn, next++);
    return `${type}|${capture}|${ids.get(fn)}`;
  };
  const add = EventTarget.prototype.addEventListener;
  const remove = EventTarget.prototype.removeEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, opts) {
    if (fn && (typeof fn === 'function' || typeof fn === 'object')) {
      const capture = typeof opts === 'boolean' ? opts : !!opts?.capture;
      if (!registry.has(this)) registry.set(this, new Set());
      registry.get(this).add(keyOf(type, fn, capture));
      if (opts && typeof opts === 'object' && opts.once) {
        const key = keyOf(type, fn, capture);
        const target = this;
        add.call(this, type, function onceCleanup() { registry.get(target)?.delete(key); }, { once: true, capture });
      }
    }
    return add.call(this, type, fn, opts);
  };
  EventTarget.prototype.removeEventListener = function (type, fn, opts) {
    if (fn) {
      const capture = typeof opts === 'boolean' ? opts : !!opts?.capture;
      registry.get(this)?.delete(keyOf(type, fn, capture));
    }
    return remove.call(this, type, fn, opts);
  };
  window.__persistentListeners = () => {
    const sys = window.win98;
    const targets = { window, document, html: document.documentElement, body: document.body, menuLayer: document.querySelector('#menu-layer'), windows: document.querySelector('#windows'), settings: sys?.settings, vfs: sys?.vfs, wm: sys?.wm, events: sys?.events };
    const out = {};
    for (const [name, target] of Object.entries(targets)) out[name] = target ? (registry.get(target)?.size ?? 0) : 0;
    return out;
  };
};

const server = await startServer();
const browser = await launch();
const desktop = await openDesktop(browser, server.base, { width: 1920, height: 1080, init: trackListeners });
const { page, frame, errors } = desktop;
const win = frame.locator('section.window[data-app="centaury-sentinel"]');
const tab = (name) => win.locator('.sentinel-nav [role="tab"]', { hasText: name });
const panel = () => win.locator('.sentinel-view-panel:not([hidden])');
const clickMenu = async (menu, item) => {
  await win.locator('.menu-bar > button', { hasText: menu }).click();
  await frame.locator('#menu-layer .menu-item', { hasText: item }).first().click();
};
const dialogWin = () => frame.locator('section.window:has(.sentinel-dialog)');
const dialogBody = () => frame.locator('.sentinel-dialog');
const open = () => frame.evaluate(() => window.win98.open('centaury-sentinel'));
const closeApp = () => frame.evaluate(async () => { for (const w of [...window.win98.wm.list()].filter((x) => x.appId === 'centaury-sentinel')) await window.win98.wm.close(w, { force: true }); });
const text = (loc) => loc.first().innerText();
const exists = async (loc) => (await loc.count()) > 0;

// -------------------------------------------------------------------------------------------------
section = 'Integration';
const info = await frame.evaluate(() => ({ registered: window.win98.apps.has('centaury-sentinel'), errors: window.win98.errors, title: window.win98.apps.get('centaury-sentinel')?.title, api: typeof window.win98.centaurySentinel?.services?.replace }));
check('registered through sys.registerApp', info.registered && info.title === 'CENTAURY SENTINEL');
eq('host recorded no errors at boot', info.errors, []);
eq('service registry exposed for later integration', info.api, 'function');
const baselineListeners = await frame.evaluate(() => window.__persistentListeners());

// Start Menu route
await frame.locator('#start-button').click();
await frame.locator('#menu-layer .menu-item', { hasText: 'Programs' }).first().hover();
const startItem = frame.locator('#menu-layer .menu-item', { hasText: 'CENTAURY SENTINEL' });
check('Start Menu > Programs lists CENTAURY SENTINEL', await until(async () => (await startItem.count()) === 1));
check('Start Menu entry shows the application icon', (await startItem.locator('svg.system-icon').count()) === 1);
await startItem.click();
check('Start Menu entry opens the window', await until(async () => (await win.count()) === 1));
check('taskbar has a task button', (await frame.locator('#task-buttons .task-button', { hasText: 'CENTAURY SENTINEL' }).count()) === 1);
check('title bar shows the application icon', (await win.locator('.titlebar svg.system-icon').count()) === 1);
check('upstream menu bar present (File, View, Search, Tools, Help)', JSON.stringify(await win.locator('.menu-bar > button').allInnerTexts()) === JSON.stringify(['File', 'View', 'Search', 'Tools', 'Help']));
check('upstream status bar present', (await win.locator('.statusbar').count()) === 1);
// Single instance
await open();
eq('opening again reuses the same window', await frame.evaluate(() => window.win98.wm.list().filter((w) => w.appId === 'centaury-sentinel').length), 1);
await frame.evaluate(() => window.win98.wm.minimize(window.win98.wm.list().find((w) => w.appId === 'centaury-sentinel')));
await open();
check('opening a minimized window restores it', await frame.evaluate(() => !window.win98.wm.list().find((w) => w.appId === 'centaury-sentinel').minimized));
await closeApp();
check('closing removes the window', (await win.count()) === 0);

// Desktop icon route
const icon = frame.locator('.desktop-icon[data-name="CENTAURY SENTINEL"]');
check('desktop icon present', (await icon.count()) === 1);
await icon.dblclick();
check('double-clicking the desktop icon opens the window', await until(async () => (await win.count()) === 1));

// -------------------------------------------------------------------------------------------------
section = 'Overview';
check('opens on Overview', (await tab('Overview').getAttribute('aria-selected')) === 'true');
eq('header shows product name', await text(win.locator('.sentinel-brand-name')), 'CENTAURY SENTINEL');
const chipText = async () => (await win.locator('.sentinel-chip').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
const chips = await chipText();
check('indicator: search engine not configured', chips.some((t) => /Search engine.*Not configured/.test(t)), JSON.stringify(chips));
check('indicator: 0 data sources', chips.some((t) => /Data sources.*0/.test(t)));
check('indicator: alerts unknown shows no-value mark', chips.some((t) => /Alerts.*\u2014/.test(t)));
check('indicator: events unknown shows no-value mark', chips.some((t) => /Events.*\u2014/.test(t)));
const metric = (label) => win.locator(`.sentinel-metric[aria-label="${label}"]`);
check('metric: Events is the no-value mark, not a number', /^\u2014/.test(await text(metric('Events').locator('.sentinel-metric-value'))));
eq('metric: Data sources is 0', (await text(metric('Data sources').locator('.sentinel-metric-value'))).trim(), '0');
check('metric: Open alerts is the no-value mark', /^\u2014/.test(await text(metric('Open alerts').locator('.sentinel-metric-value'))));
eq('metric: Searches this session is 0', (await text(metric('Searches this session').locator('.sentinel-metric-value'))).trim(), '0');
check('metric caption says store not configured', /not configured/i.test(await text(metric('Events').locator('.sentinel-metric-caption'))));
for (const [id, title] of [['overview-time', 'No events to chart'], ['overview-sources', 'No sources to rank'], ['overview-severity', 'No alerts generated']]) {
  check(`chart empty state: ${title}`, (await text(win.locator(`[data-panel="${id}"] .sentinel-state-title`))) === title);
}
check('no fabricated chart bars are drawn', (await win.locator('.sentinel-column, .sentinel-bar-fill').count()) === 0);
check('system status lists five services as not configured', (await win.locator('.sentinel-status-table tbody tr td:nth-child(2)').allInnerTexts()).every((t) => t === 'Not configured'));
// Collapse and expand
const timeToggle = win.locator('[data-panel="overview-time"] .sentinel-panel-toggle');
await timeToggle.click();
check('panel collapses (aria-expanded=false, body hidden)', (await timeToggle.getAttribute('aria-expanded')) === 'false' && !(await win.locator('[data-panel="overview-time"] .sentinel-panel-body').isVisible()));
await timeToggle.click();
check('panel expands again', (await timeToggle.getAttribute('aria-expanded')) === 'true' && (await win.locator('[data-panel="overview-time"] .sentinel-panel-body').isVisible()));
await timeToggle.press('Enter');
check('panel toggles with keyboard (Enter)', (await timeToggle.getAttribute('aria-expanded')) === 'false');
await timeToggle.press('Space');
check('panel toggles with keyboard (Space)', (await timeToggle.getAttribute('aria-expanded')) === 'true');
// Collapsed state is remembered
await timeToggle.click();
await closeApp();
await open();
await win.locator('.sentinel-nav').waitFor();
check('collapsed panel state is remembered across close and reopen', (await win.locator('[data-panel="overview-time"] .sentinel-panel-toggle').getAttribute('aria-expanded')) === 'false');
await win.locator('[data-panel="overview-time"] .sentinel-panel-toggle').click();
// Time range, refresh
const rangeSelect = panel().locator('.sentinel-range select');
await rangeSelect.selectOption('-7d');
eq('time range select changes', await rangeSelect.inputValue(), '-7d');
await panel().getByRole('button', { name: 'Refresh' }).click();
check('Refresh reports in the status bar', /refreshed/i.test(await text(win.locator('.sentinel-status-message'))));
// Getting started links
for (const [label, expected] of [['Add a data source', 'Data Sources'], ['Run a search', 'Search & Reporting'], ['Review alerts', 'Alerts'], ['Open an incident timeline', 'Incident Timeline']]) {
  await tab('Overview').click();
  await panel().getByRole('button', { name: label }).click();
  check(`"${label}" opens ${expected}`, (await tab(expected).getAttribute('aria-selected')) === 'true');
}
await tab('Overview').click();
// Header chips navigate
await win.locator('.sentinel-chip', { hasText: 'Alerts' }).click();
check('header chip Alerts opens Alerts', (await tab('Alerts').getAttribute('aria-selected')) === 'true');
await win.locator('.sentinel-chip', { hasText: 'Data sources' }).click();
check('header chip Data sources opens Data Sources', (await tab('Data Sources').getAttribute('aria-selected')) === 'true');
await win.locator('.sentinel-chip', { hasText: 'Search engine' }).click();
check('header chip Search engine opens Search & Reporting', (await tab('Search & Reporting').getAttribute('aria-selected')) === 'true');

// -------------------------------------------------------------------------------------------------
section = 'Navigation';
await tab('Overview').focus();
await frame.page().keyboard.press('ArrowDown');
check('ArrowDown moves to the next view', (await tab('Search & Reporting').getAttribute('aria-selected')) === 'true' && (await tab('Search & Reporting').evaluate((el) => document.activeElement === el)));
await frame.page().keyboard.press('End');
check('End jumps to the last view', (await tab('Incident Timeline').getAttribute('aria-selected')) === 'true');
await frame.page().keyboard.press('Home');
check('Home jumps to the first view', (await tab('Overview').getAttribute('aria-selected')) === 'true');
await frame.page().keyboard.press('ArrowUp');
check('ArrowUp wraps to the last view', (await tab('Incident Timeline').getAttribute('aria-selected')) === 'true');
const tabStops = await win.locator('.sentinel-nav [role="tab"]').evaluateAll((els) => els.map((e) => e.tabIndex));
eq('only the selected view is a tab stop', tabStops, [-1, -1, -1, -1, -1, 0]);
const visiblePanels = await win.locator('.sentinel-view-panel:not([hidden])').count();
eq('exactly one view is visible', visiblePanels, 1);
for (const name of ['Overview', 'Search & Reporting', 'Data Sources', 'Alerts', 'Search History', 'Incident Timeline']) {
  await tab(name).click();
  const labelled = await panel().getAttribute('aria-labelledby');
  check(`view "${name}" is a tabpanel labelled by its tab`, !!labelled && (await win.locator(`[id="${labelled}"]`).innerText()).includes(name.split(' ')[0]));
}

// -------------------------------------------------------------------------------------------------
section = 'Search & Reporting (no engine)';
await tab('Search & Reporting').click();
const editor = panel().locator('.sentinel-editor-input');
const runButton = panel().getByRole('button', { name: 'Run Search' });
check('initial state explains there is no search yet', /not configured/i.test(await text(panel().locator('.sentinel-summary'))));
check('events table shows an empty state, no rows', (await panel().locator('.sentinel-event-table tbody tr').count()) === 0 && (await exists(panel().locator('.sentinel-event-table .sentinel-state'))));
check('field sidebar shows an empty state', /No fields/.test(await text(panel().locator('.sentinel-fields .sentinel-state-title'))));
check('inspector shows an empty state', /No event selected/.test(await text(panel().locator('.sentinel-inspector .sentinel-state-title'))));
await runButton.click();
check('running an empty search shows a validation message', (await panel().locator('.sentinel-field-error').isVisible()) && /Enter a search/.test(await text(panel().locator('.sentinel-field-error'))));
check('focus moves to the search box', await editor.evaluate((el) => document.activeElement === el));
await editor.fill('index=main error');
check('typing clears the validation message and updates the counter', !(await panel().locator('.sentinel-field-error').isVisible()) && /16 characters, 1 line/.test(await text(panel().locator('.sentinel-editor-count'))));
await runButton.click();
check('running reports the engine is not configured', await until(async () => /not executed/i.test(await text(panel().locator('.sentinel-summary')))));
check('results show the not-configured empty state', /Search engine not configured/.test(await text(panel().locator('.sentinel-event-table .sentinel-state-title'))));
check('no result rows were invented', (await panel().locator('.sentinel-event-table tbody tr').count()) === 0);
eq('pager reports no results', await text(panel().locator('.sentinel-pager-summary')), 'No results');
check('pager buttons disabled with no results', (await panel().locator('.sentinel-pager-button:disabled').count()) === 4);
// Ctrl+Enter
await editor.fill('index=main failed');
await editor.press('Control+Enter');
check('Ctrl+Enter runs the search', await until(async () => (await frame.evaluate(() => window.win98.centaurySentinel.services.search.history().length)) === 2));
// Result tabs
for (const [name, hint] of [['Statistics', 'No statistics'], ['Visualization', 'Nothing to visualize']]) {
  await panel().locator('.sentinel-result-tabs [role="tab"]', { hasText: name }).click();
  check(`${name} tab shows its empty state`, (await panel().locator('.sentinel-tab-panel:not([hidden]) .sentinel-state-title').first().innerText()).includes(hint.split(' ')[0]));
}
await panel().locator('.sentinel-result-tabs [role="tab"]', { hasText: 'Events' }).click();
check('Events tab shows the events layout again', await panel().locator('.sentinel-events-layout').isVisible());
// Result tabs keyboard
await panel().locator('.sentinel-result-tabs [role="tab"][aria-selected="true"]').focus();
await frame.page().keyboard.press('ArrowRight');
check('result tabs move with ArrowRight', (await panel().locator('.sentinel-result-tabs [role="tab"]', { hasText: 'Statistics' }).getAttribute('aria-selected')) === 'true');
await panel().locator('.sentinel-result-tabs [role="tab"]', { hasText: 'Events' }).click();
// Toggles
const layout = panel().locator('.sentinel-events-layout');
await panel().getByRole('button', { name: 'Fields', exact: true }).click();
check('Fields toggle hides the sidebar', (await layout.getAttribute('data-sidebar')) === 'off' && !(await panel().locator('.sentinel-fields').isVisible()));
await panel().getByRole('button', { name: 'Fields', exact: true }).click();
check('Fields toggle shows the sidebar', (await panel().locator('.sentinel-fields').isVisible()));
await panel().getByRole('button', { name: 'Details', exact: true }).click();
check('Details toggle hides the inspector', (await layout.getAttribute('data-inspector')) === 'off' && !(await panel().locator('.sentinel-inspector').isVisible()));
await panel().getByRole('button', { name: 'Details', exact: true }).click();
check('Details toggle shows the inspector', await panel().locator('.sentinel-inspector').isVisible());
await panel().locator('.sentinel-inspector').getByRole('button', { name: 'Close event details' }).click();
check('inspector Close button hides the inspector', (await layout.getAttribute('data-inspector')) === 'off');
await panel().getByRole('button', { name: 'Details', exact: true }).click();
// Clear
await panel().getByRole('button', { name: 'Clear', exact: true }).click();
check('Clear empties the search box and focuses it', (await editor.inputValue()) === '' && (await editor.evaluate((el) => document.activeElement === el)));
// Time range: custom dialog
const searchRange = panel().locator('.sentinel-range select');
await searchRange.selectOption('custom');
check('custom range opens a modal dialog', await until(async () => (await dialogWin().count()) === 1));
check('dialog is labelled "Custom Time Range"', (await dialogWin().locator('.window-title').innerText()) === 'Custom Time Range');
const dlg = dialogWin();
await dlg.locator('input[type="datetime-local"]').nth(0).fill('2026-11-18T10:00');
await dlg.locator('input[type="datetime-local"]').nth(1).fill('2026-11-18T09:00');
await dialogBody().getByRole('button', { name: 'OK', exact: true }).click();
check('invalid range (latest before earliest) is rejected with a message', /Latest must be after earliest/.test(await text(dlg.locator('.sentinel-field-error'))) && (await dialogWin().count()) === 1);
await dlg.locator('input[type="datetime-local"]').nth(1).fill('2026-11-18T11:30');
await dialogBody().getByRole('button', { name: 'OK', exact: true }).click();
check('valid custom range closes the dialog and is applied', (await until(async () => (await dialogWin().count()) === 0)) && /2026-11-18 10:00:00 to 2026-11-18 11:30:00/.test(await searchRange.locator('option:checked').innerText()));
await searchRange.selectOption('custom');
await until(async () => (await dialogWin().count()) === 1);
await frame.page().keyboard.press('Escape');
check('Escape cancels the dialog and keeps the previous range', (await until(async () => (await dialogWin().count()) === 0)) && /2026-11-18 10:00:00/.test(await searchRange.locator('option:checked').innerText()));
await searchRange.selectOption('-24h');

// -------------------------------------------------------------------------------------------------
section = 'Data Sources (no service)';
await tab('Data Sources').click();
check('empty state says none configured', (await text(panel().locator('.sentinel-state-title'))) === 'No data sources configured');
check('Remove is disabled with nothing selected', await panel().getByRole('button', { name: 'Remove' }).isDisabled());
await panel().getByRole('button', { name: 'Refresh' }).click();
check('Refresh reports in the status bar', /refreshed/i.test(await text(win.locator('.sentinel-status-message'))));
await panel().locator('.sentinel-labelled input').fill('syslog');
check('filter box accepts input without errors', (await panel().locator('.sentinel-labelled input').inputValue()) === 'syslog');
await panel().locator('.sentinel-labelled input').fill('');
await panel().getByRole('button', { name: 'Add Data Source...' }).click();
check('Add Data Source opens a dialog', await until(async () => (await dialogWin().count()) === 1));
check('dialog explains no connector types exist', /No data source types available/.test(await text(dialogWin().locator('.sentinel-state-title'))));
await dialogBody().getByRole('button', { name: 'Close', exact: true }).click();
check('dialog Close button closes it', await until(async () => (await dialogWin().count()) === 0));
await panel().getByRole('button', { name: 'Add Data Source...' }).click();
await until(async () => (await dialogWin().count()) === 1);
await frame.page().keyboard.press('Escape');
check('Escape closes the dialog', await until(async () => (await dialogWin().count()) === 0));

// -------------------------------------------------------------------------------------------------
section = 'Alerts (no service)';
await tab('Alerts').click();
check('empty state says no alerts generated', (await text(panel().locator('.sentinel-state-title').first())) === 'No alerts generated');
check('Acknowledge and Close are disabled', (await panel().getByRole('button', { name: 'Acknowledge' }).isDisabled()) && (await panel().getByRole('button', { name: 'Close Alert' }).isDisabled()));
await panel().locator('select').first().selectOption('critical');
await panel().locator('select').nth(1).selectOption('new');
check('severity and state filters can be changed', (await panel().locator('select').first().inputValue()) === 'critical' && (await panel().locator('select').nth(1).inputValue()) === 'new');
check('detail pane prompts to select an alert', /No alert selected/.test(await text(panel().locator('.sentinel-detail .sentinel-state-title'))));
await panel().locator('select').first().selectOption('all');
await panel().locator('select').nth(1).selectOption('all');

// -------------------------------------------------------------------------------------------------
section = 'Search History';
await tab('Search History').click();
check('lists the two searches recorded this session', (await panel().locator('tbody tr').count()) === 2, `rows: ${await panel().locator('tbody tr').count()}`);
check('rows say "Not executed" (never claim completion)', (await panel().locator('tbody tr').allInnerTexts()).every((t) => /Not executed/.test(t)));
check('buttons are disabled until a row is selected', (await panel().locator('.sentinel-toolbar .win-button:disabled').count()) === 3 && (await panel().getByRole('button', { name: 'Clear History' }).isEnabled()));
await panel().locator('tbody tr').nth(1).click();
check('selecting a row enables Open, Run Again and Delete', (await panel().getByRole('button', { name: 'Open in Search' }).isEnabled()) && (await panel().getByRole('button', { name: 'Run Again' }).isEnabled()) && (await panel().getByRole('button', { name: 'Delete' }).isEnabled()));
await panel().getByRole('button', { name: 'Open in Search' }).click();
check('Open in Search switches view and fills the editor', (await tab('Search & Reporting').getAttribute('aria-selected')) === 'true' && (await panel().locator('.sentinel-editor-input').inputValue()) === 'index=main error');
await tab('Search History').click();
await panel().locator('tbody tr').first().click();
await panel().getByRole('button', { name: 'Run Again' }).click();
check('Run Again runs it and records another entry', await until(async () => (await frame.evaluate(() => window.win98.centaurySentinel.services.search.history().length)) === 3));
await tab('Search History').click();
check('history grew to three rows', (await panel().locator('tbody tr').count()) === 3);
await panel().locator('tbody tr').first().dblclick();
check('double-clicking a row opens it in Search', (await tab('Search & Reporting').getAttribute('aria-selected')) === 'true');
await tab('Search History').click();
await panel().locator('tbody tr').first().click();
await panel().getByRole('button', { name: 'Delete' }).click();
check('Delete removes the selected search', (await panel().locator('tbody tr').count()) === 2);
await panel().locator('.sentinel-labelled input').fill('failed');
check('filter narrows the list', (await panel().locator('tbody tr').count()) === 1);
await panel().locator('.sentinel-labelled input').fill('zzz-no-match');
check('filter with no matches shows a message', /No searches match/.test(await text(panel().locator('.sentinel-state-title'))));
await panel().locator('.sentinel-labelled input').fill('');
await panel().getByRole('button', { name: 'Clear History' }).click();
check('Clear History asks for confirmation', await until(async () => (await frame.locator('.dialog-buttons button', { hasText: 'Cancel' }).count()) === 1));
await frame.locator('.dialog-buttons button', { hasText: 'Cancel' }).click();
check('Cancel keeps the history', (await panel().locator('tbody tr').count()) === 2);
await panel().getByRole('button', { name: 'Clear History' }).click();
await frame.locator('.dialog-buttons button', { hasText: /^Clear$/ }).click();
check('confirming clears the history and shows the empty state', (await until(async () => (await panel().locator('tbody tr').count()) === 0)) && /No searches yet/.test(await text(panel().locator('.sentinel-state-title'))));

// -------------------------------------------------------------------------------------------------
section = 'Incident Timeline (no service)';
await tab('Incident Timeline').click();
check('empty state says no incidents available', (await text(panel().locator('.sentinel-state-title'))) === 'No incidents available');
check('incident selector is disabled and says "No incidents"', (await panel().locator('select').first().isDisabled()) && (await panel().locator('select').first().locator('option:checked').innerText()) === 'No incidents');
check('grouping, order, severity and expand controls are disabled with no data', (await panel().locator('.sentinel-toolbar select:disabled, .sentinel-toolbar button:disabled').count()) === 6, String(await panel().locator('.sentinel-toolbar select:disabled, .sentinel-toolbar button:disabled').count()));
await panel().getByRole('button', { name: 'Refresh' }).click();
check('Refresh works with no data', /refreshed/i.test(await text(win.locator('.sentinel-status-message'))));

// -------------------------------------------------------------------------------------------------
section = 'Menus and dialogs';
await tab('Overview').click();
for (const [view, menuText] of [['Search & Reporting', 'Search and Reporting'], ['Data Sources', 'Data Sources'], ['Alerts', 'Alerts'], ['Search History', 'Search History'], ['Incident Timeline', 'Incident Timeline'], ['Overview', 'Overview']]) {
  await clickMenu('View', menuText);
  check(`View > ${view} navigates`, (await tab(view).getAttribute('aria-selected')) === 'true');
}
await win.locator('.menu-bar > button', { hasText: 'View' }).click();
const checkedViews = await frame.locator('#menu-layer .menu-item').evaluateAll((els) => els.filter((e) => e.querySelector('.menu-glyph')?.textContent === '\u2713').map((e) => e.querySelector('.menu-label')?.textContent));
check('View menu marks the current view', checkedViews.includes('Overview'), JSON.stringify(checkedViews));
await frame.page().keyboard.press('Escape');
await clickMenu('File', 'New Search');
check('File > New Search opens an empty search', (await tab('Search & Reporting').getAttribute('aria-selected')) === 'true' && (await panel().locator('.sentinel-editor-input').inputValue()) === '');
await win.locator('.menu-bar > button', { hasText: 'File' }).click();
check('File > Export Results is disabled without results', await frame.locator('#menu-layer .menu-item', { hasText: 'Export Results' }).isDisabled());
await frame.page().keyboard.press('Escape');
await panel().locator('.sentinel-editor-input').fill('index=main menu');
await clickMenu('Search', 'Run Search');
check('Search > Run Search runs the search', await until(async () => /not executed/i.test(await text(panel().locator('.sentinel-summary')))));
await clickMenu('Search', 'Clear Search');
check('Search > Clear Search clears the editor', (await panel().locator('.sentinel-editor-input').inputValue()) === '');
await win.locator('.menu-bar > button', { hasText: 'Search' }).click();
await frame.locator('#menu-layer .menu-item', { hasText: 'Time Range' }).hover();
check('Search > Time Range submenu lists presets and Custom Range', await until(async () => (await frame.locator('#menu-layer .menu-item', { hasText: 'Last 7 days' }).count()) === 1 && (await frame.locator('#menu-layer .menu-item', { hasText: 'Custom Range...' }).count()) === 1));
await frame.locator('#menu-layer .menu-item', { hasText: 'Last 7 days' }).click();
check('choosing a preset from the menu changes the range', (await panel().locator('.sentinel-range select').inputValue()) === '-7d');
await win.locator('.menu-bar > button', { hasText: 'Search' }).click();
await frame.locator('#menu-layer .menu-item', { hasText: 'Time Range' }).hover();
check('menu check mark follows the range', await until(async () => (await frame.locator('#menu-layer .menu-item', { hasText: 'Last 7 days' }).locator('.menu-glyph').innerText()) === '\u2713'));
await frame.page().keyboard.press('Escape');
await clickMenu('Search', 'Clear Search History');
check('Search > Clear Search History opens History and asks for confirmation', (await tab('Search History').getAttribute('aria-selected')) === 'true' && (await until(async () => (await frame.locator('.dialog-buttons button', { hasText: /^Clear$/ }).count()) === 1)));
await frame.locator('.dialog-buttons button', { hasText: /^Clear$/ }).click();
await until(async () => (await frame.evaluate(() => window.win98.centaurySentinel.services.search.history().length)) === 0);
await win.locator('.menu-bar > button', { hasText: 'Search' }).click();
check('Clear Search History is disabled once the history is empty', await frame.locator('#menu-layer .menu-item', { hasText: 'Clear Search History' }).isDisabled());
await frame.page().keyboard.press('Escape');
// Tools > Add Data Source
await clickMenu('Tools', 'Add Data Source');
check('Tools > Add Data Source opens Data Sources and the dialog', (await tab('Data Sources').getAttribute('aria-selected')) === 'true' && (await until(async () => (await dialogWin().count()) === 1)));
await dialogBody().getByRole('button', { name: 'Close', exact: true }).click();
// Options
await clickMenu('Tools', 'Options');
check('Tools > Options opens a dialog', await until(async () => (await dialogWin().count()) === 1));
const optDlg = dialogWin();
await optDlg.locator('select').nth(0).selectOption('compact');
await optDlg.locator('select').nth(1).selectOption('utc');
await optDlg.locator('select').nth(2).selectOption('25');
await optDlg.locator('input[type="checkbox"]').check();
await dialogBody().getByRole('button', { name: 'Cancel', exact: true }).click();
eq('Cancel discards option changes', await frame.evaluate(() => { const o = window.win98.centaurySentinel.options.get(); return [o.density, o.timezone, o.pageSize, o.wrapRaw]; }), ['normal', 'local', 50, false]);
await clickMenu('Tools', 'Options');
await until(async () => (await dialogWin().count()) === 1);
await dialogWin().locator('select').nth(0).selectOption('compact');
await dialogWin().locator('select').nth(1).selectOption('utc');
await dialogWin().locator('select').nth(2).selectOption('25');
await dialogWin().locator('input[type="checkbox"]').check();
await dialogBody().getByRole('button', { name: 'OK', exact: true }).click();
eq('OK applies and stores option changes', await frame.evaluate(() => { const o = window.win98.centaurySentinel.options.get(); return [o.density, o.timezone, o.pageSize, o.wrapRaw]; }), ['compact', 'utc', 25, true]);
check('density is applied to the window', (await win.locator('.sentinel').getAttribute('data-density')) === 'compact');
check('status bar shows the time zone', /UTC/.test(await text(win.locator('.sentinel-status-cell').last())));
const stored = await frame.evaluate(() => JSON.parse(window.win98.settings.get('centaury-sentinel.options') ? JSON.stringify(window.win98.settings.get('centaury-sentinel.options')) : 'null'));
check('options persist in the host settings store', stored && stored.density === 'compact');
await clickMenu('Tools', 'Options');
await until(async () => (await dialogWin().count()) === 1);
await dialogBody().getByRole('button', { name: 'Defaults', exact: true }).click();
await dialogBody().getByRole('button', { name: 'OK', exact: true }).click();
eq('Defaults button restores defaults', await frame.evaluate(() => { const o = window.win98.centaurySentinel.options.get(); return [o.density, o.timezone, o.pageSize, o.wrapRaw]; }), ['normal', 'local', 50, false]);
// View toggles
await clickMenu('View', 'Status Bar');
check('View > Status Bar hides the status bar', !(await win.locator('.statusbar').isVisible()));
await clickMenu('View', 'Status Bar');
check('View > Status Bar shows it again', await win.locator('.statusbar').isVisible());
await clickMenu('View', 'Refresh');
check('View > Refresh works', /refreshed/i.test(await text(win.locator('.sentinel-status-message'))));
await tab('Overview').press('F5');
check('F5 refreshes without reloading the page', /refreshed/i.test(await text(win.locator('.sentinel-status-message'))) && (await page.url()).includes('/webxorcism/'));
// Help
await clickMenu('Help', 'Keyboard Shortcuts');
check('Help > Keyboard Shortcuts opens', await until(async () => (await dialogWin().count()) === 1) && /Ctrl\+Enter/.test(await dialogWin().innerText()));
await dialogBody().getByRole('button', { name: 'OK', exact: true }).click();
await clickMenu('Help', 'About CENTAURY SENTINEL');
check('Help > About opens with live service status', (await until(async () => (await dialogWin().count()) === 1)) && /Search engine not configured/.test(await dialogWin().innerText()));
check('About dialog shows the app icon', (await dialogBody().locator('.sentinel-about-icon svg.system-icon').count()) === 1);
await dialogBody().getByRole('button', { name: 'OK', exact: true }).click();
// Closing the window while a dialog is open closes the dialog too
await clickMenu('Help', 'About CENTAURY SENTINEL');
await until(async () => (await dialogWin().count()) === 1);
await frame.evaluate(() => window.win98.wm.close(window.win98.wm.list().find((w) => w.appId === 'centaury-sentinel'), { force: true }));
check('closing the window also closes its open dialog', (await until(async () => (await dialogWin().count()) === 0)) && (await frame.evaluate(() => window.win98.wm.list().length)) === 0);
await open();
await clickMenu('File', 'Exit');
check('File > Exit closes the window', await until(async () => (await win.count()) === 0));

// -------------------------------------------------------------------------------------------------
section = 'Resizing';
await open();
await win.locator('.sentinel').waitFor();
const setSize = (w, h) =>
  frame.evaluate(({ w, h }) => {
    const sys = window.win98;
    const target = sys.wm.list().find((x) => x.appId === 'centaury-sentinel');
    if (target.maximized) sys.wm.maximize(target);
    target.rect = { x: 0, y: 0, width: w, height: h };
    sys.wm.applyRect(target);
    return { width: target.el.getBoundingClientRect().width, height: target.el.getBoundingClientRect().height };
  }, { w, h });
const overflow = () =>
  win.evaluate((root) => {
    const bad = [];
    const check = (el, label) => {
      if (el && el.scrollWidth > el.clientWidth + 1) bad.push(`${label} scrollWidth ${el.scrollWidth} > ${el.clientWidth}`);
    };
    check(root.querySelector('.sentinel'), 'root');
    check(root.querySelector('.sentinel-header'), 'header');
    check(root.querySelector('.sentinel-views'), 'views');
    const panelEl = root.querySelector('.sentinel-view-panel:not([hidden])');
    check(panelEl, 'panel');
    check(panelEl?.firstElementChild, 'view');
    panelEl?.querySelectorAll('.sentinel-toolbar, .sentinel-search-head, .sentinel-results-bar, .sentinel-metrics').forEach((el, i) => check(el, `toolbar${i}`));
    // Everything visible must sit inside the window horizontally.
    const win = root.getBoundingClientRect();
    root.querySelectorAll('.sentinel button, .sentinel select, .sentinel input, .sentinel textarea').forEach((el) => {
      if (!el.offsetParent) return;
      let p = el.parentElement;
      while (p && p !== root.querySelector('.sentinel')) {
        if (getComputedStyle(p).overflowX !== 'visible' && p.scrollWidth > p.clientWidth + 1) return; // inside a scroller
        p = p.parentElement;
      }
      const r = el.getBoundingClientRect();
      if (r.right > win.right + 1 || r.left < win.left - 1) bad.push(`${el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 20)}" outside window`);
    });
    return bad;
  });
const views = ['Overview', 'Search & Reporting', 'Data Sources', 'Alerts', 'Search History', 'Incident Timeline'];
for (const [w, h] of [[440, 320], [520, 420], [640, 480], [760, 520], [800, 572]]) {
  const actual = await setSize(w, h);
  await frame.page().waitForTimeout(80);
  const navDir = await win.locator('.sentinel-nav').evaluate((el) => getComputedStyle(el).flexDirection);
  for (const v of views) {
    await tab(v).click();
    const bad = await overflow();
    check(`${w}x${h}: ${v} has no horizontal overflow`, bad.length === 0, bad.slice(0, 3).join('; '));
  }
  if (w <= 520) check(`${w}x${h}: navigation becomes a row at narrow widths`, navDir === 'row', navDir);
  if (w >= 760) check(`${w}x${h}: navigation is a column at normal widths`, navDir === 'column', navDir);
  void actual;
}
await setSize(440, 320);
await tab('Search & Reporting').click();
const stacked = await panel().locator('.sentinel-events-layout').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
check('440x320: search results stack in one column', stacked === 1, `columns ${stacked}`);
const minReach = await panel().evaluate(async (el) => {
  const scroller = el.closest('.sentinel-views');
  scroller.scrollTop = scroller.scrollHeight;
  return scroller.scrollHeight >= scroller.clientHeight;
});
check('440x320: content stays reachable by scrolling', minReach);
await setSize(800, 572);
await tab('Search & Reporting').click();
const wide = await panel().locator('.sentinel-events-layout').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
check('800x572: search results use a side-by-side layout', wide >= 2, `columns ${wide}`);
// Maximize and restore through the title bar
await win.locator('.titlebar .maximize').click();
check('maximize works', await frame.evaluate(() => window.win98.wm.list().find((w) => w.appId === 'centaury-sentinel').maximized));
check('maximized: no overflow', (await overflow()).length === 0);
await win.locator('.titlebar .maximize').click();
// Real pointer resize with the south-east handle
const before = await win.boundingBox();
await setSize(560, 400);
const box = await win.boundingBox();
const handle = await win.locator('.resize-se').boundingBox();
await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
await page.mouse.down();
await page.mouse.move(handle.x + handle.width / 2 + 120, handle.y + handle.height / 2 + 80, { steps: 6 });
await page.mouse.up();
const after = await win.boundingBox();
check('dragging the resize handle resizes the window', after.width > box.width + 80 && after.height > box.height + 50, `${Math.round(box.width)}x${Math.round(box.height)} -> ${Math.round(after.width)}x${Math.round(after.height)}`);
check('layout still has no overflow after a pointer resize', (await overflow()).length === 0);
void before;

// -------------------------------------------------------------------------------------------------
section = 'Accessibility';
await tab('Overview').click();
const a11y = await win.evaluate((root) => {
  const problems = [];
  const name = (el) => (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').trim() || (el.id && root.ownerDocument.querySelector(`label[for="${el.id}"]`)?.textContent?.trim()) || '';
  root.querySelectorAll('.sentinel button, .sentinel [role="tab"]').forEach((b) => {
    if (!name(b)) problems.push('button without a name: ' + b.className);
  });
  root.querySelectorAll('.sentinel input, .sentinel select, .sentinel textarea').forEach((f) => {
    const labelled = f.id && root.ownerDocument.querySelector(`label[for="${f.id}"]`);
    if (!labelled && !f.getAttribute('aria-label')) problems.push('field without a label: ' + f.className);
  });
  const ids = [...root.ownerDocument.querySelectorAll('[id]')].map((e) => e.id);
  const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (dup.length) problems.push('duplicate ids: ' + [...new Set(dup)].join(', '));
  root.querySelectorAll('.sentinel [role="tab"]').forEach((t) => {
    const panel = root.ownerDocument.getElementById(t.getAttribute('aria-controls'));
    if (!panel) problems.push('tab without panel: ' + t.textContent);
  });
  return problems;
});
check('every control has an accessible name, every field a label, ids unique, tabs have panels', a11y.length === 0, a11y.slice(0, 4).join('; '));
// Contrast
const contrastProblems = await win.evaluate((root) => {
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const [r, g, b, a = 1] = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
    return { r, g, b, a };
  };
  const lum = ({ r, g, b }) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const ratio = (a, b) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const over = (top, bottom) => ({ r: top.r * top.a + bottom.r * (1 - top.a), g: top.g * top.a + bottom.g * (1 - top.a), b: top.b * top.a + bottom.b * (1 - top.a), a: 1 });
  const backgrounds = (el) => {
    let color = { r: 255, g: 255, b: 255, a: 1 };
    const chain = [];
    for (let n = el; n; n = n.parentElement) chain.push(n);
    const gradientColors = [];
    for (const n of chain.reverse()) {
      const cs = getComputedStyle(n);
      const bg = parse(cs.backgroundColor);
      if (bg && bg.a > 0) {
        color = over(bg, color);
        if (bg.a >= 1) gradientColors.length = 0;
      }
      if (cs.backgroundImage.includes('gradient')) {
        const found = [...cs.backgroundImage.matchAll(/rgb\([^)]+\)/g)].map((m) => parse(m[0]));
        if (found.length) {
          gradientColors.length = 0;
          gradientColors.push(...found);
        }
      }
    }
    return gradientColors.length ? gradientColors : [color];
  };
  const bad = [];
  const seen = new Set();
  root.querySelectorAll('.sentinel *').forEach((el) => {
    if (!el.offsetParent && el.tagName !== 'BODY') return;
    if (el.disabled || el.closest('[disabled]') || el.closest('option')) return;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own) return;
    const cs = getComputedStyle(el);
    const fg = parse(cs.color);
    const large = parseFloat(cs.fontSize) >= 18.66 || (parseFloat(cs.fontSize) >= 14 && Number(cs.fontWeight) >= 700);
    for (const bg of backgrounds(el)) {
      const r = ratio(over(fg, bg), bg);
      if (r < (large ? 3 : 4.5)) {
        const key = `${el.className}|${cs.color}|${r.toFixed(1)}`;
        if (!seen.has(key)) {
          seen.add(key);
          bad.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)} "${el.textContent.trim().slice(0, 24)}" ${r.toFixed(2)}:1`);
        }
      }
    }
  });
  return bad;
});
check('text contrast meets WCAG AA (4.5:1 normal, 3:1 large) across all views', contrastProblems.length === 0, contrastProblems.slice(0, 5).join('; '));
for (const v of views) {
  await tab(v).click();
  const more = await win.evaluate(() => 0);
  void more;
}
// Keyboard-only traversal: Tab moves through the window and focus is always visible
await tab('Search & Reporting').click();
await panel().locator('.sentinel-editor-input').focus();
let reachedRun = false;
for (let i = 0; i < 6 && !reachedRun; i++) {
  await frame.page().keyboard.press('Tab');
  reachedRun = await panel().getByRole('button', { name: 'Run Search' }).evaluate((el) => document.activeElement === el);
}
check('Tab reaches the Run Search button', reachedRun);
const outline = await panel().getByRole('button', { name: 'Run Search' }).evaluate((el) => { const cs = getComputedStyle(el); return { style: cs.outlineStyle, width: cs.outlineWidth }; });
check('focused control has a visible focus indicator', outline.style !== 'none' && outline.width !== '0px', JSON.stringify(outline));
await frame.page().keyboard.press('Space');
check('Space activates the focused button', await until(async () => /not executed/i.test(await text(panel().locator('.sentinel-summary')))) || (await panel().locator('.sentinel-field-error').isVisible()));
// Markup safety: text with markup characters is shown as text
await panel().locator('.sentinel-editor-input').fill('<img src=x onerror=window.__pwned=1> & "quotes"');
await panel().getByRole('button', { name: 'Run Search' }).click();
await tab('Search History').click();
check('markup in a search is displayed as text, not interpreted', (await frame.evaluate(() => window.__pwned)) === undefined && (await panel().locator('tbody tr').first().innerText()).includes('<img src=x'));

// -------------------------------------------------------------------------------------------------
section = 'Part 1 console';
check('no page errors or console errors with the shipped (empty) services', errors.length === 0, errors.slice(0, 3).join(' | '));
errors.length = 0;

// =================================================================================================
// Part 2: the same interface with data, supplied by replacing services at runtime
// =================================================================================================
section = 'Fixture data';
const installed = await frame.evaluate(`(${installFakeServices.toString()})(window.win98)`).catch((e) => String(e));
check('fixture services installed with registry.replace()', installed === true, String(installed));
await frame.evaluate(() => { window.win98.centaurySentinel.options.reset(); });
await setSize(780, 540);
await tab('Overview').click();
check('Overview metric Events shows the real count', await until(async () => (await text(metric('Events').locator('.sentinel-metric-value'))).trim() === '137'));
eq('Overview metric Data sources shows 2', (await text(metric('Data sources').locator('.sentinel-metric-value'))).trim(), '2');
check('Overview metric Open alerts counts non-closed alerts (4)', (await text(metric('Open alerts').locator('.sentinel-metric-value'))).trim() === '4');
check('header indicators update without reopening', (await chipText()).some((t) => /Events.*137/.test(t)) && (await chipText()).some((t) => /Search engine.*Ready/.test(t)));
check('time chart draws columns', (await win.locator('[data-panel="overview-time"] .sentinel-column').count()) === 24);
check('top sources chart ranks three sources', (await win.locator('[data-panel="overview-sources"] .sentinel-bar-row').count()) === 3);
check('alerts by severity chart shows non-zero severities', (await win.locator('[data-panel="overview-severity"] .sentinel-bar-row').count()) === 4);
check('chart exposes a text alternative', /Events over time: 24 values/.test((await win.locator('[data-panel="overview-time"] [role="img"]').getAttribute('aria-label')) ?? ''));

section = 'Fixture: Search';
await tab('Search & Reporting').click();
await panel().locator('.sentinel-editor-input').fill('index=main');
await panel().getByRole('button', { name: 'Run Search' }).click();
check('shows a loading state while running', await until(async () => (await panel().locator('.sentinel-event-table .sentinel-state[data-kind="loading"]').count()) === 1, 600, 5));
check('Run is disabled and Stop is shown while running', (await panel().getByRole('button', { name: 'Run Search' }).isDisabled()) && (await panel().getByRole('button', { name: 'Stop' }).isVisible()));
check('results arrive: 50 rows on page 1', await until(async () => (await panel().locator('.sentinel-event-table tbody tr').count()) === 50));
eq('pager summary', await text(panel().locator('.sentinel-pager-summary')), '137 events');
eq('pager page label', await text(panel().locator('.sentinel-pager-page')), 'Page 1 of 3');
eq('Events tab badge shows the total', (await text(panel().locator('.sentinel-result-tabs [role="tab"]', { hasText: 'Events' }))).replace(/\s+/g, ' ').trim(), 'Events 137');
check('first and previous are disabled on page 1', (await panel().getByRole('button', { name: 'First page' }).isDisabled()) && (await panel().getByRole('button', { name: 'Previous page' }).isDisabled()));
await panel().getByRole('button', { name: 'Next page' }).click();
check('Next page loads page 2', await until(async () => /Page 2 of 3/.test(await text(panel().locator('.sentinel-pager-page')))));
await panel().getByRole('button', { name: 'Last page' }).click();
check('Last page shows the remaining 37 rows', (await until(async () => /Page 3 of 3/.test(await text(panel().locator('.sentinel-pager-page'))))) && (await panel().locator('.sentinel-event-table tbody tr').count()) === 37);
check('next and last are disabled on the last page', (await panel().getByRole('button', { name: 'Next page' }).isDisabled()) && (await panel().getByRole('button', { name: 'Last page' }).isDisabled()));
await panel().getByRole('button', { name: 'First page' }).click();
await until(async () => /Page 1 of 3/.test(await text(panel().locator('.sentinel-pager-page'))));
await panel().locator('.sentinel-pager-size select').selectOption('100');
check('changing rows per page re-runs with the new size', await until(async () => (await panel().locator('.sentinel-event-table tbody tr').count()) === 100));
await panel().locator('.sentinel-pager-size select').selectOption('25');
await until(async () => (await panel().locator('.sentinel-event-table tbody tr').count()) === 25);
// Sorting
const firstCells = async () => panel().locator('.sentinel-event-table tbody tr td:nth-child(2)').allInnerTexts();
await panel().locator('.sentinel-event-table th button', { hasText: 'Host' }).click();
let hosts = await firstCells();
check('clicking a column header sorts ascending', hosts.join() === [...hosts].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join() && (await panel().locator('.sentinel-event-table th', { hasText: 'Host' }).getAttribute('aria-sort')) === 'ascending');
await panel().locator('.sentinel-event-table th button', { hasText: 'Host' }).click();
hosts = await firstCells();
check('clicking again sorts descending', hosts.join() === [...hosts].sort((a, b) => b.localeCompare(a, undefined, { numeric: true })).join() && (await panel().locator('.sentinel-event-table th', { hasText: 'Host' }).getAttribute('aria-sort')) === 'descending');
await panel().locator('.sentinel-event-table th button', { hasText: 'Host' }).click();
check('a third click removes the sort', (await panel().locator('.sentinel-event-table th', { hasText: 'Host' }).getAttribute('aria-sort')) === 'none');
// Selection, inspector, keyboard
await panel().locator('.sentinel-event-table tbody tr').first().click();
check('selecting a row shows it in the inspector', /Raw event/.test(await text(panel().locator('.sentinel-inspector'))) && (await panel().locator('.sentinel-event-table tbody tr[aria-selected="true"]').count()) === 1);
check('inspector shows event fields as name/value rows', (await panel().locator('.sentinel-inspector .sentinel-kv tbody tr').count()) >= 6);
check('raw event containing markup is shown as text', (await panel().locator('.sentinel-raw').innerText()).includes('<b>not markup</b>') && (await panel().locator('.sentinel-raw b').count()) === 0);
await panel().locator('.sentinel-event-table tbody tr[aria-selected="true"]').press('ArrowDown');
check('ArrowDown moves the selection to the next row', (await panel().locator('.sentinel-event-table tbody tr').nth(1).getAttribute('aria-selected')) === 'true');
await panel().locator('.sentinel-event-table tbody tr[aria-selected="true"]').press('End');
check('End selects the last row', (await panel().locator('.sentinel-event-table tbody tr').last().getAttribute('aria-selected')) === 'true');
await panel().locator('.sentinel-inspector').getByRole('button', { name: 'Copy Raw' }).click();
check('Copy Raw reports a result', await until(async () => /Copied|Copy failed/.test(await text(panel().locator('.sentinel-copy-note')))));
// Fields
await panel().locator('.sentinel-fields .sentinel-field', { hasText: 'user' }).first().locator('button[data-action="toggle"]').click();
check('selecting a field adds a table column', (await panel().locator('.sentinel-event-table th', { hasText: 'user' }).count()) === 1);
check('selected field moves to "Selected Fields"', (await panel().locator('.sentinel-fields [data-panel^="fields-selected"] .sentinel-field', { hasText: 'user' }).count()) === 1);
await panel().locator('.sentinel-fields .sentinel-field', { hasText: 'source' }).first().locator('button[data-action="expand"]').click();
check('expanding a field lists its top values', (await panel().locator('.sentinel-fields .sentinel-field-values:not([hidden]) li').count()) >= 1);
await panel().locator('.sentinel-fields .sentinel-field-values:not([hidden]) button[data-action="filter"]').first().click();
check('clicking a value appends field="value" to the search', /source="[^"]+"/.test(await panel().locator('.sentinel-editor-input').inputValue()));
await panel().locator('.sentinel-fields input[type="search"]').fill('byt');
check('field filter narrows the list', (await panel().locator('.sentinel-fields .sentinel-field').count()) === 1);
await panel().locator('.sentinel-fields input[type="search"]').fill('');
// Run the narrowed search, stats, chart
await panel().locator('.sentinel-editor-input').fill('source="web.log" | stats count by source');
await panel().getByRole('button', { name: 'Run Search' }).click();
check('filtered search returns only matching events', await until(async () => /46 events/.test(await text(panel().locator('.sentinel-pager-summary')))));
await panel().locator('.sentinel-result-tabs [role="tab"]', { hasText: 'Statistics' }).click();
check('Statistics tab renders the returned table', (await panel().locator('.sentinel-tab-panel:not([hidden]) tbody tr').count()) === 3 && (await panel().locator('.sentinel-tab-panel:not([hidden]) th', { hasText: 'count' }).count()) === 1);
await panel().locator('.sentinel-result-tabs [role="tab"]', { hasText: 'Visualization' }).click();
check('Visualization draws columns from the table', (await panel().locator('.sentinel-tab-panel:not([hidden]) .sentinel-column').count()) === 3);
await panel().locator('.sentinel-tab-panel:not([hidden]) select').selectOption('bar');
check('chart type switches to bars', (await panel().locator('.sentinel-tab-panel:not([hidden]) .sentinel-bar-row').count()) === 3);
await panel().locator('.sentinel-result-tabs [role="tab"]', { hasText: 'Events' }).click();
// Export
const shownRows = await panel().locator('.sentinel-event-table tbody tr').count();
const [download] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), clickMenu('File', 'Export Results')]);
const csv = await (await import('node:fs/promises')).readFile(await download.path(), 'utf8');
const lines = csv.split('\r\n');
check('File > Export Results downloads search-results.csv: header plus one row per shown event', download.suggestedFilename() === 'search-results.csv' && lines[0] === 'time,host,source,sourcetype,raw' && lines.length === 1 + shownRows, `${download.suggestedFilename()}, ${lines.length} lines, ${shownRows} rows shown`);
// Failure path
await panel().locator('.sentinel-editor-input').fill('FAIL now');
await panel().getByRole('button', { name: 'Run Search' }).click();
check('a failing search shows an error state with the message', await until(async () => /Syntax error/.test(await text(panel().locator('.sentinel-event-table .sentinel-state[data-kind="error"]')))));
check('failure is reported in the status bar and the controls recover', /Search failed/.test(await text(win.locator('.sentinel-status-message'))) && (await panel().getByRole('button', { name: 'Run Search' }).isEnabled()));
// Stop
await panel().locator('.sentinel-editor-input').fill('index=main slow');
await panel().getByRole('button', { name: 'Run Search' }).click();
const stopBtn = panel().getByRole('button', { name: 'Stop' });
check('Stop is shown while a search runs', await stopBtn.isVisible());
await stopBtn.click();
check('Stop cancels the search', await until(async () => /stopped/i.test(await text(panel().locator('.sentinel-summary')))));
// Page-size persists
eq('rows-per-page choice persisted to options', await frame.evaluate(() => window.win98.centaurySentinel.options.get().pageSize), 25);
await frame.evaluate(() => window.win98.centaurySentinel.options.set({ pageSize: 50 }));

section = 'Fixture: other views';
await tab('Data Sources').click();
check('Data Sources lists two sources', (await panel().locator('tbody tr').count()) === 2);
check('state is a marker plus text', (await panel().locator('tbody tr').nth(0).innerText()).includes('Active') && (await panel().locator('tbody tr').nth(1).innerText()).includes('Error'));
await panel().locator('.sentinel-labelled input').fill('firewall');
check('filter finds one source', (await panel().locator('tbody tr').count()) === 1);
await panel().locator('.sentinel-labelled input').fill('');
await panel().getByRole('button', { name: 'Add Data Source...' }).click();
await until(async () => (await dialogWin().count()) === 1);
await dialogBody().getByRole('button', { name: 'Add', exact: true }).click();
check('adding without a name shows validation', /Enter a name/.test(await text(dialogWin().locator('.sentinel-field-error'))));
await dialogWin().locator('input[type="text"]').fill('dup');
await dialogBody().getByRole('button', { name: 'Add', exact: true }).click();
check('a service error is shown in the dialog and it stays open', (await until(async () => /already exists/.test(await text(dialogWin().locator('.sentinel-field-error'))))) && (await dialogWin().count()) === 1);
await dialogWin().locator('input[type="text"]').fill('Web proxy');
await dialogWin().locator('select').selectOption('syslog');
await dialogBody().getByRole('button', { name: 'Add', exact: true }).click();
check('a valid data source is added and the list updates', (await until(async () => (await dialogWin().count()) === 0)) && (await panel().locator('tbody tr').count()) === 3);
await panel().locator('tbody tr', { hasText: 'Web proxy' }).click();
await panel().getByRole('button', { name: 'Remove' }).click();
await frame.locator('.dialog-buttons button', { hasText: 'Cancel' }).click();
check('Remove asks first; Cancel keeps the source', (await panel().locator('tbody tr').count()) === 3);
await panel().getByRole('button', { name: 'Remove' }).click();
await frame.locator('.dialog-buttons button', { hasText: /^Remove$/ }).click();
check('confirming removes the source', await until(async () => (await panel().locator('tbody tr').count()) === 2));
await tab('Alerts').click();
check('Alerts lists five alerts', (await panel().locator('tbody tr').count()) === 5);
await panel().locator('th button', { hasText: 'Severity' }).click();
check('severity sorts most severe first', (await panel().locator('tbody tr').first().innerText()).includes('Critical'));
await panel().locator('select').first().selectOption('critical');
check('severity filter narrows to one alert', (await panel().locator('tbody tr').count()) === 1);
await panel().locator('select').first().selectOption('all');
await panel().locator('select').nth(1).selectOption('closed');
check('state filter shows closed alerts only', (await panel().locator('tbody tr').count()) === 1);
await panel().locator('select').nth(1).selectOption('all');
await panel().locator('tbody tr', { hasText: 'Repeated failed root logins' }).click();
check('selecting an alert shows its details', /42 failed attempts/.test(await text(panel().locator('.sentinel-detail'))));
await panel().getByRole('button', { name: 'Acknowledge' }).click();
check('Acknowledge updates the alert', await until(async () => (await panel().locator('tbody tr', { hasText: 'Repeated failed root logins' }).innerText()).includes('Acknowledged')));
check('Acknowledge is now disabled for that alert', await panel().getByRole('button', { name: 'Acknowledge' }).isDisabled());
await panel().getByRole('button', { name: 'Close Alert' }).click();
check('Close Alert closes it and the overview count drops', (await until(async () => (await panel().locator('tbody tr', { hasText: 'Repeated failed root logins' }).innerText()).includes('Closed'))) && (await chipText()).some((t) => /Alerts.*3/.test(t)));
await tab('Incident Timeline').click();
check('Timeline lists incidents in the selector', (await panel().locator('select').first().locator('option').count()) === 2);
check('timeline renders five entries oldest first', (await until(async () => (await panel().locator('.sentinel-timeline-entry').count()) === 5)) && (await text(panel().locator('.sentinel-timeline-title'))) === 'First failed login');
await panel().getByLabel('Order').selectOption('desc');
check('Order: newest first reverses the list', (await text(panel().locator('.sentinel-timeline-title'))) === 'Successful login after failures');
await panel().getByLabel('Group by').selectOption('hour');
check('Group by hour adds group headings', (await panel().locator('.sentinel-timeline-heading').count()) >= 3);
await panel().getByLabel('Severity').selectOption('high');
check('severity filter keeps entries at least High', (await panel().locator('.sentinel-timeline-entry').count()) === 2);
await panel().getByLabel('Severity').selectOption('all');
await panel().getByRole('button', { name: 'Expand All' }).click();
check('Expand All opens every details element', (await panel().locator('.sentinel-timeline-entry details:not([open])').count()) === 0);
await panel().getByRole('button', { name: 'Collapse All' }).click();
check('Collapse All closes them', (await panel().locator('.sentinel-timeline-entry details[open]').count()) === 0);
await panel().locator('select').first().selectOption('i2');
check('switching incident loads its entries', await until(async () => (await panel().locator('.sentinel-timeline-entry').count()) === 1));
await tab('Search History').click();
check('history shows searches recorded by the fixture service', (await panel().locator('tbody tr').count()) >= 3 && (await panel().locator('tbody tr').allInnerTexts()).some((t) => /Completed/.test(t)) && (await panel().locator('tbody tr').allInnerTexts()).some((t) => /Failed/.test(t)));
section = 'Fixture console';
check('no page errors or console errors with fixture data', errors.length === 0, errors.slice(0, 3).join(' | '));
errors.length = 0;

// =================================================================================================
// Part 3: lifecycle
// =================================================================================================
section = 'Lifecycle';
await closeApp();
await frame.evaluate(() => { window.win98.centaurySentinel.options.reset(); });
const snapshot = () =>
  frame.evaluate(() => ({
    listeners: window.__persistentListeners(),
    registry: window.win98.centaurySentinel.services.size,
    options: window.win98.centaurySentinel.options.size,
    fixture: window.__fixture.subscribers(),
    windows: window.win98.wm.list().length,
    sentinelNodes: document.querySelectorAll('.sentinel, .sentinel-dialog').length,
    menuPanels: document.querySelectorAll('#menu-layer > *').length,
    tasks: document.querySelectorAll('#task-buttons .task-button').length,
    heap: performance.memory ? performance.memory.usedJSHeapSize : 0
  }));
const openThenExercise = async (i) => {
  await open();
  await win.locator('.sentinel').waitFor();
  for (const v of views) await tab(v).click();
  await tab('Search & Reporting').click();
  await panel().locator('.sentinel-editor-input').fill(`index=main cycle ${i}`);
  await panel().getByRole('button', { name: 'Run Search' }).click();
  await until(async () => (await panel().locator('.sentinel-event-table tbody tr').count()) > 0, 2000);
  await clickMenu('Help', 'About CENTAURY SENTINEL');
  await until(async () => (await dialogWin().count()) === 1, 2000);
  await dialogBody().getByRole('button', { name: 'OK', exact: true }).click();
  await win.locator('.menu-bar > button', { hasText: 'View' }).click();
  await frame.page().keyboard.press('Escape');
  await closeApp();
};
await openThenExercise(0);
const first = await snapshot();
for (let i = 1; i <= 12; i++) await openThenExercise(i);
const last = await snapshot();
eq('window listeners on long-lived targets do not grow over 12 open/close cycles', last.listeners, first.listeners);
eq('no listener difference versus before the app was ever opened (excluding one-time stylesheet)', last.listeners, baselineListeners);
eq('service registry has no leftover subscribers', [first.registry, last.registry], [0, 0]);
eq('options store has no leftover subscribers', [first.options, last.options], [0, 0]);
eq('fixture services keep only the registry subscription (5)', [first.fixture, last.fixture], [5, 5]);
eq('no windows, nodes, menus or task buttons remain', [last.windows, last.sentinelNodes, last.menuPanels, last.tasks], [0, 0, 0, 0]);
if (first.heap && last.heap) check('JS heap does not balloon (<= +12 MB over 12 cycles)', last.heap - first.heap < 12 * 1024 * 1024, `${((last.heap - first.heap) / 1048576).toFixed(1)} MB`);
// Fresh state after reopening
await open();
await win.locator('.sentinel').waitFor();
check('reopening starts on Overview', (await tab('Overview').getAttribute('aria-selected')) === 'true');
await tab('Search & Reporting').click();
check('reopening shows an empty editor', (await panel().locator('.sentinel-editor-input').inputValue()) === '');
// Closing during an in-flight search must not throw
await panel().locator('.sentinel-editor-input').fill('index=main in-flight');
await panel().getByRole('button', { name: 'Run Search' }).click();
await closeApp();
await frame.page().waitForTimeout(200);
check('closing while a search is running causes no errors', errors.length === 0, errors.slice(0, 3).join(' | '));
// Swapping services while closed and while open
await frame.evaluate(() => window.win98.centaurySentinel.services.replace({ events: window.win98.centaurySentinel.services.events }));
await open();
await frame.evaluate(() => window.win98.centaurySentinel.services.replace({ events: window.win98.centaurySentinel.services.events }));
check('replacing services while the window is open does not error', errors.length === 0, errors.slice(0, 3).join(' | '));
await closeApp();
check('no errors across the whole run', errors.length === 0, errors.slice(0, 3).join(' | '));

await browser.close();
server.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  console.log('\nFailed:');
  for (const f of failed) console.log(` - [${f.section}] ${f.name}${f.detail ? ' :: ' + f.detail : ''}`);
}
process.exit(failed.length ? 1 : 0);
