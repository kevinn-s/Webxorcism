// M1 end-to-end check: the desktop renders inside the monitor screen and pointer input lands correctly.
// Usage: npm run build && npm run e2e:m1   (needs a Chromium; set CHROME_PATH or install via `npx playwright install chromium`)
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { findChrome } from './lib/e2e-harness.mjs';

const DIST = resolve('dist');
const SUBPATH = '/webxorcism/'; // simulates a GitHub Pages project site, proves base './' works
const T = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.mp4': 'video/mp4' };

const server = http.createServer(async (req, res) => {
  const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
  if (!url.startsWith(SUBPATH)) { res.writeHead(404); return res.end(); }
  let rel = url.slice(SUBPATH.length) || 'index.html';
  if (rel.endsWith('/')) rel += 'index.html';
  const file = normalize(join(DIST, rel));
  if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'content-type': T[extname(file)] ?? 'application/octet-stream' });
    res.end(data);
  } catch { res.writeHead(404); res.end(); }
}).listen(0);
await new Promise((r) => server.once('listening', r));
const base = `http://localhost:${server.address().port}${SUBPATH}`;

const browser = await chromium.launch({
  executablePath: findChrome(),
});
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!ok) failed++; };

for (const [w, h] of [[1920, 1080], [1366, 768], [1280, 1024]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base);
  await page.waitForSelector('#intro.is-title', { timeout: 10000 });
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => [...document.querySelectorAll('iframe')].some((f) => f.src.includes('/desktop/')));
  await page.waitForFunction(() => !document.getElementById('intro'));
  const frame = page.frames().find((f) => f.url().includes('/desktop/'));
  await frame.waitForFunction(() => !!window.win98 && window.win98.started !== undefined, null, { timeout: 20000 });
  await page.waitForTimeout(3500);

  // Where the 800x600 desktop is on the page, read from the page.
  const box = await page.evaluate(() => document.getElementById('os').getBoundingClientRect().toJSON());
  const k = box.width / 800;
  const toPage = (x, y) => [box.x + x * k, box.y + y * k];

  const vp = await frame.evaluate(() => [innerWidth, innerHeight]);
  check(`${w}x${h} desktop sees 800x600`, vp[0] === 800 && vp[1] === 600, JSON.stringify(vp));

  const startBox = await frame.evaluate(() => document.querySelector('#start-button').getBoundingClientRect().toJSON());
  await page.mouse.click(...toPage(startBox.x + startBox.width / 2, startBox.y + startBox.height / 2));
  await page.waitForTimeout(400);
  const expanded = await frame.evaluate(() => document.querySelector('#start-button').getAttribute('aria-expanded'));
  check(`${w}x${h} Start Menu opens from a click`, expanded === 'true');
  await page.keyboard.press('Escape');

  const r0 = await frame.evaluate(() => {
    const win = document.querySelector('#windows').lastElementChild;
    return { win: win.getBoundingClientRect().toJSON(), tb: win.querySelector('.titlebar').getBoundingClientRect().toJSON() };
  });
  const [tx, ty] = toPage(r0.tb.x + 60, r0.tb.y + r0.tb.height / 2);
  await page.mouse.move(tx, ty);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(tx - i * 10 * k, ty + i * 5 * k);
  await page.mouse.up();
  await page.waitForTimeout(250);
  const r1 = await frame.evaluate(() => document.querySelector('#windows').lastElementChild.getBoundingClientRect().toJSON());
  const dx = r1.x - r0.win.x, dy = r1.y - r0.win.y;
  check(`${w}x${h} window drag moves exactly -100,+50 OS px`, Math.abs(dx + 100) < 0.5 && Math.abs(dy - 50) < 0.5, `(${dx.toFixed(2)}, ${dy.toFixed(2)})`);
  check(`${w}x${h} no page errors`, errors.length === 0, errors.join('; '));
  if (w === 1366) await page.screenshot({ path: 'dist/e2e-1366x768.png' });
  await page.close();
}

await browser.close();
server.close();
console.log(failed ? `\n${failed} check(s) failed` : '\nAll M1 checks passed');
process.exit(failed ? 1 : 0);
