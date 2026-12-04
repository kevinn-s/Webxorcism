// Event Viewer end-to-end check, run against the production build inside the real Win98 desktop.
// Usage: npm run build && npm run e2e:event-viewer   (CHROME_PATH=/path/to/chrome if no Playwright browser is installed)
//
// Covers: registration and launch, the channels tree + counts, the filter toolbar (Event ID / level / search /
// clear), sorting by Date & Time and Event ID, the detail view with structured metadata, pinning to the
// Incident Timeline (pin / replace / unpin), the completion hook, and board collapse. Ends with an open/close
// cycle that asserts no errors.
import { launch, openDesktop, startServer } from './lib/e2e-harness.mjs';

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' :: ' + detail : ''}`);
};
const until = async (fn, ms = 4000, step = 50) => {
  const end = Date.now() + ms;
  for (;;) {
    try {
      if (await fn()) return true;
    } catch {}
    if (Date.now() > end) return false;
    await new Promise(r => setTimeout(r, step));
  }
};

const server = await startServer();
const browser = await launch();
const { page, frame, errors } = await openDesktop(browser, server.base, { width: 1680, height: 1050 });

const win = frame.locator('section.window[data-app="event-viewer"]');
const rows = () => win.locator('.ev-table tbody tr');
const tree = name => win.locator('.ev-tree-item', { hasText: name });
const closeApp = () => frame.evaluate(async () => { for (const w of [...window.win98.wm.list()].filter(x => x.appId === 'event-viewer')) await window.win98.wm.close(w, { force: true }); });

// --- Integration / launch ---
const info = await frame.evaluate(() => ({ registered: window.win98.apps.has('event-viewer'), title: window.win98.apps.get('event-viewer')?.title, errors: window.win98.errors }));
check('registered through sys.registerApp as "Event Viewer"', info.registered && info.title === 'Event Viewer');
check('host recorded no errors at boot', info.errors.length === 0, JSON.stringify(info.errors));

await frame.locator('.desktop-icon[data-name="Event Viewer"]').dblclick();
check('desktop icon opens the window', await until(async () => (await win.count()) === 1));
check('menu bar present (Log, View, Timeline, Help)', JSON.stringify(await win.locator('.menu-bar > button').allInnerTexts()) === JSON.stringify(['Log', 'View', 'Timeline', 'Help']));

// --- Channels tree with counts ---
const treeLabels = await win.locator('.ev-tree-item').allInnerTexts();
check('tree lists Application, Security and System logs with counts', treeLabels.length === 3 && treeLabels.every(t => /\d/.test(t)), treeLabels.join(' | '));

// Default channel is Security, with the whole night in it
const securityRows = await rows().count();
check('default channel shows its events', securityRows > 10, String(securityRows));

// --- Level/type icon on the row ---
check('row renders a retro level icon', (await win.locator('.ev-table tbody .ev-type-icon svg').count()) >= 1);

// --- Detail view with structured metadata (the 592 event is in Security) ---
await win.locator('.ev-id-input').fill('592');
await page.waitForTimeout(80);
await rows().first().click();
const detailText = await win.locator('.ev-detail-panel').innerText();
check('detail shows the full description and Event ID', /Event ID 592/.test(detailText), detailText.slice(0, 40));
const dataText = await win.locator('.ev-detail-data').innerText();
check('detail shows Process Name / Parent Process / Command Line', /Process Name/.test(dataText) && /Parent Process/.test(dataText) && /Command Line/.test(dataText));

// --- Filtering across channels ---
await win.locator('.ev-clear').click();
await tree('Application').click();
await page.waitForTimeout(80);
const applicationRows = await rows().count();
check('switching channel shows that channel only', applicationRows > 0 && applicationRows < securityRows, String(applicationRows));
await win.locator('.ev-level-select').selectOption('Information');
await page.waitForTimeout(80);
check('level filter with no matches empties the list', (await rows().count()) === 0, String(await rows().count()));
await win.locator('.ev-clear').click();
await page.waitForTimeout(80);
check('Clear Filters restores the channel view', (await rows().count()) === applicationRows);

// Event ID filter
await tree('System').click();
await win.locator('.ev-id-input').fill('6008');
await page.waitForTimeout(80);
check('exact Event ID filter matches the unexpected shutdowns', (await rows().count()) === 2, String(await rows().count()));
await win.locator('.ev-id-input').fill('1234');
await page.waitForTimeout(80);
check('non-matching Event ID empties the list', (await rows().count()) === 0);
await win.locator('.ev-clear').click();

// --- Sorting ---
await tree('Security').click();
await win.locator('.ev-table thead button[data-sort="eventId"]').click();
check('sorting by Event ID sets aria-sort', (await win.locator('.ev-table th.ev-col-id').getAttribute('aria-sort')) !== 'none');
await win.locator('.ev-table thead button[data-sort="time"]').click();
check('sorting by Date & Time sets aria-sort', (await win.locator('.ev-table th.ev-col-time').getAttribute('aria-sort')) !== 'none');

// --- Pin to Timeline from the detail view ---
await rows().first().click();
await win.locator('.ev-pin-btn').click();
await frame.locator('#menu-layer .menu-item', { hasText: 'Execution' }).first().click();
await page.waitForTimeout(100);
check('timeline slot shows the pinned event chip', (await win.locator('.ev-tl-slot.is-filled .ev-tl-chip').count()) === 1);
check('the pin is in the game state, one record in its slot', await frame.evaluate(() => { const p = window.win98.game.select('pins'); return Object.keys(p).length === 1 && typeof p.execution === 'string'; }));
check('timeline counter advances to 1/6', /1 \/ 6/.test(await win.locator('.ev-tl-counter').innerText()));
check('pinned row shows a pin marker', (await win.locator('.ev-table tbody tr.is-pinned').count()) === 1);
check('detail reports the pinned slot', /Pinned to: Execution/.test(await win.locator('.ev-detail-panel').innerText()));

// Completion hook via the public API
const state1 = await frame.evaluate(() => window.win98.eventViewer.timeline.getState());
check('completion hook reports filled=1 of 6', state1.filled === 1 && state1.total === 6 && state1.complete === false, JSON.stringify({ filled: state1.filled, total: state1.total }));

// --- Replace: pin the same event into a different slot (moves it) ---
await win.locator('.ev-pin-btn').click();
await frame.locator('#menu-layer .menu-item', { hasText: 'Initial Access' }).first().click();
await page.waitForTimeout(100);
const state2 = await frame.evaluate(() => window.win98.eventViewer.timeline.getState());
check('pinning the same event elsewhere moves it (still 1 filled)', state2.filled === 1 && state2.slots.find(s => s.id === 'initial-access').pinnedEventId !== null && state2.slots.find(s => s.id === 'execution').pinnedEventId === null);

// --- Unpin from the board ---
await win.locator('.ev-tl-slot.is-filled .ev-tl-unpin').first().click();
await page.waitForTimeout(100);
check('the game state follows a move and an unpin', await frame.evaluate(() => Object.keys(window.win98.game.select('pins')).length === 0));
check('unpinning clears the slot and the counter', /0 \/ 6/.test(await win.locator('.ev-tl-counter').innerText()) && (await win.locator('.ev-table tbody tr.is-pinned').count()) === 0);

// --- Collapse the board ---
await win.locator('.ev-tl-collapse').click();
await page.waitForTimeout(80);
check('board collapses to a rail', (await win.locator('.ev-timeline.is-collapsed').count()) === 1);
await win.locator('.ev-tl-collapse').click();
await page.waitForTimeout(80);
check('board expands again', (await win.locator('.ev-timeline.is-collapsed').count()) === 0);

// --- Lifecycle ---
await closeApp();
check('closing removes the window', (await win.count()) === 0);
check('no runtime errors across the whole run', errors.length === 0, JSON.stringify(errors));

const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
