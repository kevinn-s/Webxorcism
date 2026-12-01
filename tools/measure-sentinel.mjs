// Layout measurements for the default window size, with fixture data loaded. Prints sizes so cramped regions are visible
// without looking at a screenshot. Also saves PNGs of each view to dist/ for a human to open.
import { launch, openDesktop, startServer } from './lib/e2e-harness.mjs';
import { installFakeServices } from './lib/sentinel-fixtures.mjs';

const server = await startServer();
const browser = await launch();
const { page, frame } = await openDesktop(browser, server.base, { width: 1920, height: 1080 });
const withData = process.argv.includes('--data');
await frame.evaluate('window.win98.open("centaury-sentinel")');
if (withData) await frame.evaluate(`(${installFakeServices.toString()})(window.win98)`);
const win = frame.locator('section.window[data-app="centaury-sentinel"]');
await win.locator('.sentinel-nav').waitFor();
const size = process.argv.find((a) => /^\d+x\d+$/.test(a));
if (size) {
  const [w, h] = size.split('x').map(Number);
  await frame.evaluate(({ w, h }) => {
    const sys = window.win98;
    const target = sys.wm.list().find((x) => x.appId === 'centaury-sentinel');
    target.rect = { x: 0, y: 0, width: w, height: h };
    sys.wm.applyRect(target);
  }, { w, h });
}
const rect = (sel) => win.locator(sel).first().evaluate((el) => { const r = el.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}`; }).catch(() => 'n/a');
const tab = (name) => win.locator('.sentinel-nav [role="tab"]', { hasText: name });
const out = {};
out.window = await rect('.window-body');
out.header = await rect('.sentinel-header');
out.nav = await rect('.sentinel-nav');
out.views = await rect('.sentinel-views');
await tab('Overview').click();
await page.waitForTimeout(300);
out.overview = { view: await rect('.sentinel-view-panel:not([hidden]) .sentinel-view'), metrics: await rect('.sentinel-metrics'), timeChart: await rect('[data-panel="overview-time"]') };
await page.screenshot({ path: 'dist/measure-overview.png' });
await tab('Search & Reporting').click();
if (withData) {
  await win.locator('.sentinel-editor-input').fill('index=main');
  await win.getByRole('button', { name: 'Run Search' }).click();
  await win.locator('.sentinel-event-table tbody tr').first().waitFor();
  await win.locator('.sentinel-event-table tbody tr').first().click();
}
await page.waitForTimeout(300);
out.search = {
  editor: await rect('.sentinel-editor'),
  options: await rect('.sentinel-search-options'),
  results: await rect('.sentinel-results'),
  layout: await rect('.sentinel-events-layout'),
  fields: await rect('.sentinel-fields'),
  table: await rect('.sentinel-event-table .sentinel-grid'),
  pager: await rect('.sentinel-pager'),
  inspector: await rect('.sentinel-inspector'),
  visibleRows: await win.locator('.sentinel-event-table tbody tr').evaluateAll((rows) => {
    const scroller = rows[0]?.closest('.sentinel-grid-scroll');
    if (!scroller) return 0;
    const box = scroller.getBoundingClientRect();
    return rows.filter((r) => { const b = r.getBoundingClientRect(); return b.top >= box.top && b.bottom <= box.bottom + 1; }).length;
  }),
};
await page.screenshot({ path: 'dist/measure-search.png' });
for (const [name, key] of [['Data Sources', 'sources'], ['Alerts', 'alerts'], ['Search History', 'history'], ['Incident Timeline', 'timeline']]) {
  await tab(name).click();
  await page.waitForTimeout(250);
  out[key] = { toolbar: await rect('.sentinel-view-panel:not([hidden]) .sentinel-toolbar'), grid: await rect('.sentinel-view-panel:not([hidden]) .sentinel-grid, .sentinel-view-panel:not([hidden]) .sentinel-timeline-frame') };
  await page.screenshot({ path: `dist/measure-${key}.png` });
}
console.log(JSON.stringify(out, null, 1));
await browser.close();
server.close();
