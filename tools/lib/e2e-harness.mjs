// Shared helpers for the browser end-to-end checks: serve dist/ like GitHub Pages (under a subpath),
// launch Chromium, open the monitor scene and wait until the Win98 desktop inside it is ready.
import { existsSync, readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { homedir } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';
import { chromium } from 'playwright-core';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.mp4': 'video/mp4' };

/** Find a Chromium: CHROME_PATH, or a Playwright download in the default cache. */
export function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const cache = join(homedir(), '.cache', 'ms-playwright');
  if (!existsSync(cache)) return undefined;
  for (const dir of readdirSync(cache).filter((d) => d.startsWith('chromium-')).sort().reverse()) {
    const candidate = join(cache, dir, 'chrome-linux64', 'chrome');
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
}

/** Serve `dist/` under `/webxorcism/`, which is how a GitHub Pages project site is laid out. */
export async function startServer({ dist = resolve('dist'), subpath = '/webxorcism/' } = {}) {
  const server = http.createServer(async (req, res) => {
    const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
    if (!url.startsWith(subpath)) {
      res.writeHead(404);
      return res.end();
    }
    let rel = url.slice(subpath.length) || 'index.html';
    if (rel.endsWith('/')) rel += 'index.html';
    const file = normalize(join(dist, rel));
    if (!file.startsWith(dist)) {
      res.writeHead(403);
      return res.end();
    }
    try {
      const data = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  server.listen(0);
  await new Promise((r) => server.once('listening', r));
  return { base: `http://localhost:${server.address().port}${subpath}`, close: () => server.close() };
}

export async function launch() {
  return chromium.launch({ executablePath: findChrome() });
}

/**
 * Wait for the desktop iframe to exist and finish booting. The outer page creates the iframe after its own
 * async boot step (stage planning), which can be after the page's load event.
 */
export async function desktopFrame(page, timeout = 30000) {
  const end = Date.now() + timeout;
  let frame;
  while (!(frame = page.frames().find((f) => f.url().includes('/desktop/')))) {
    if (Date.now() > end) throw new Error('desktop iframe did not appear');
    // Without a stage jump the title screen comes first and the scene mounts only after a key press.
    if (await page.$('#intro.is-title:not(.is-leaving)')) await page.keyboard.press('Enter');
    await page.waitForTimeout(50);
  }
  await frame.waitForFunction(() => document.body.dataset.ready === 'true', null, { timeout: Math.max(1000, end - Date.now()) });
  return frame;
}

/**
 * Open the scene and wait for the desktop to finish booting.
 * Returns the page, the desktop frame, and helpers that convert desktop coordinates into page coordinates.
 */
export async function openDesktop(browser, base, { width = 1366, height = 768, init } = {}) {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text());
  });
  if (init) await page.addInitScript(init);
  await page.goto(base);
  const frame = await desktopFrame(page);
  // Close the Welcome window upstream opens on first run so it does not cover the app.
  await frame.evaluate(() => {
    for (const win of [...window.win98.wm.list()]) window.win98.wm.close(win, { force: true });
  });
  // Where the 800x600 desktop is on the page: read from the page, so a new backdrop needs no change here.
  const box = await page.evaluate(() => document.getElementById('os').getBoundingClientRect().toJSON());
  const k = box.width / 800;
  const ox = box.x;
  const oy = box.y;
  /** Desktop (800x600) coordinates to page coordinates. */
  const toPage = (x, y) => [ox + x * k, oy + y * k];
  return { page, frame, errors, toPage, scale: k };
}
