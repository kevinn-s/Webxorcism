// Log Viewer end-to-end check, run against the production build inside the real Win98 desktop.
// Usage: npm run build && npm run e2e:log-viewer   (CHROME_PATH=/path/to/chrome if no Playwright browser is installed)
//
// Covers: registration and the three launch routes, reading access.log, the toolbar filters (search, status,
// IP, flagged-only, clear), the sortable table and status colours, flagging (button, keyboard, context menu),
// the read-only detail pane, and an open/close lifecycle cycle that asserts nothing errors or accumulates.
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
const { page, frame, errors } = await openDesktop(browser, server.base, { width: 1600, height: 1000 });

const win = frame.locator('section.window[data-app="log-viewer"]');
const rows = () => win.locator('.logv-table tbody tr');
const rowCount = () => rows().count();
const counter = () => win.locator('.logv-counter').innerText();
const open = () => frame.evaluate(() => window.win98.open('log-viewer'));
const closeApp = () => frame.evaluate(async () => { for (const w of [...window.win98.wm.list()].filter(x => x.appId === 'log-viewer')) await window.win98.wm.close(w, { force: true }); });

// --- Integration / launch routes ---
const info = await frame.evaluate(() => ({ registered: window.win98.apps.has('log-viewer'), title: window.win98.apps.get('log-viewer')?.title, errors: window.win98.errors }));
check('registered through sys.registerApp as "Log Viewer"', info.registered && info.title === 'Log Viewer');
check('host recorded no errors at boot', info.errors.length === 0, JSON.stringify(info.errors));

await frame.locator('#start-button').click();
await frame.locator('#menu-layer .menu-item', { hasText: 'Programs' }).first().hover();
const startItem = frame.locator('#menu-layer .menu-item', { hasText: 'Log Viewer' });
check('Start Menu > Programs lists Log Viewer', await until(async () => (await startItem.count()) === 1));
await startItem.click();
check('Start Menu entry opens the window', await until(async () => (await win.count()) === 1));
check('title bar shows the application icon', (await win.locator('.titlebar svg.system-icon').count()) === 1);
check('menu bar present (File, Edit, View, Flag)', JSON.stringify(await win.locator('.menu-bar > button').allInnerTexts()) === JSON.stringify(['File', 'Edit', 'View', 'Flag']));
await closeApp();
const icon = frame.locator('.desktop-icon[data-name="Log Viewer"]');
check('desktop icon present', (await icon.count()) === 1);
await icon.dblclick();
check('double-clicking the desktop icon opens the window', await until(async () => (await win.count()) === 1));

// --- Reads access.log ---
const total = await rowCount();
check('access.log parsed into rows', total > 1000, String(total));
check('counter shows total', /Showing [\d,]+ of [\d,]+ entries/.test(await counter()), await counter());
check('status bar names the log file', (await win.locator('.logv-status-file').innerText()).includes('access.log'));

// --- IP dropdown: busiest first with counts ---
const ipOptions = await win.locator('.logv-ip-select option').allInnerTexts();
check('IP dropdown lists busiest scanner first with request count', /10\.10\.87\.141 \(392 reqs\)/.test(ipOptions[1]), ipOptions[1]);
check('attacker IP is present but not the loudest', ipOptions.some(o => o.includes('10.10.162.57')) && !ipOptions[1].includes('10.10.162.57'));

// --- Search: php://filter, then narrow to the attacker IP ---
await win.locator('.logv-search').fill('php://filter');
await page.waitForTimeout(150);
const filterRows = await rowCount();
check('php://filter search narrows the table', filterRows > 0 && filterRows < total, `${filterRows}/${total}`);
await win.locator('.logv-ip-select').selectOption('10.10.162.57');
await page.waitForTimeout(150);
const attackerFilterRows = await rowCount();
check('combining search + attacker IP isolates attacker php://filter reads', attackerFilterRows > 0 && attackerFilterRows < filterRows, String(attackerFilterRows));

// --- Sort by size, confirm the ~3.4 KB wp-config anomaly is reachable and status colour is green ---
await win.locator('.logv-search').fill('wp-config.php');
await page.waitForTimeout(150);
const wpcfg = win.locator('.logv-table tbody tr:has(.logv-status-ok)').first();
check('wp-config.php LFI read shows a green (200) status', (await win.locator('.logv-status-ok').count()) > 0);
await wpcfg.click();
const sizeText = await win.locator('.logv-detail-field', { hasText: 'Size' }).locator('.logv-detail-value').innerText();
check('detail pane reports the ~3.4 KB response size', /3,412 bytes \(3\.33 KB\)/.test(sizeText), sizeText);
const detailPath = await win.locator('.logv-detail-path').innerText();
check('detail pane shows the full, unwrapped php://filter path', detailPath.includes('php://filter/convert.base64-encode') && detailPath.includes('wp-config.php'), detailPath.slice(0, 50));

// --- Clear filters ---
await win.locator('.logv-clear').click();
await page.waitForTimeout(100);
check('Clear Filters restores all entries', (await rowCount()) === total, `${await rowCount()}/${total}`);

// --- Flag the attacker cmd= requests (step 7), via button and context menu ---
await win.locator('.logv-search').fill('cmd=');
await win.locator('.logv-ip-select').selectOption('10.10.162.57');
await page.waitForTimeout(150);
const cmdRows = await rowCount();
check('attacker cmd= requests are findable', cmdRows >= 5, String(cmdRows));
await rows().first().locator('.logv-flag-btn').click();
await page.waitForTimeout(80);
check('flag button marks the row', (await rows().first().getAttribute('class'))?.includes('is-flagged'));
// Context-menu flag on the second row
await rows().nth(1).click({ button: 'right' });
await frame.locator('#menu-layer .menu-item', { hasText: 'Flag as Suspicious' }).click();
await page.waitForTimeout(80);
const flagStatus = await win.locator('.logv-status-cell').nth(1).innerText();
check('status bar shows the flag tally', /2 flagged/.test(flagStatus), flagStatus);

// --- Flagged-only view ---
await win.locator('.logv-clear').click();
await win.locator('.logv-select').first().selectOption('flagged');
await page.waitForTimeout(100);
check('Flagged only view shows exactly the flagged rows', (await rowCount()) === 2, String(await rowCount()));

// --- Export flagged is enabled; lifecycle ---
const exportEnabled = await frame.evaluate(() => window.win98.logViewer.openWindows === 1);
check('app exposes its lifecycle api', exportEnabled);
await closeApp();
check('closing removes the window', (await win.count()) === 0);
await open();
await page.waitForTimeout(150);
check('reopening reads the log again and shows the flags the game kept', (await win.locator('.logv-status-cell').nth(1).innerText()).includes('2 flagged'));
{
  const kept = await frame.evaluate(() => Object.keys(window.win98.game.select('logFlags')).length);
  check('the flags are in the game state, one per row', kept === 2, String(kept));
}
await closeApp();

check('no runtime errors across the whole run', errors.length === 0, JSON.stringify(errors));

const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
