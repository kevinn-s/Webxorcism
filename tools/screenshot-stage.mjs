// Developer aid: take screenshots of a stage jump at a few viewport sizes, to check the scene by eye.
// `node tools/screenshot-stage.mjs <checkpoint-id> [out-dir]` (needs dist-stage/: `npm run test:stage` builds it).
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { launch, startServer } from './lib/e2e-harness.mjs';

const id = process.argv[2] ?? 's2-safe-mode';
const out = resolve(process.argv[3] ?? '/tmp/shots');
mkdirSync(out, { recursive: true });
const server = await startServer({ dist: resolve('dist-stage') });
const browser = await launch();
try {
  for (const [w, h] of [[1920, 1080], [1366, 768], [1280, 1024], [440, 320]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.goto(`${server.base}?stage=${encodeURIComponent(id)}`);
    await page.waitForFunction(() => window.__webxorcism?.applied, null, { timeout: 20000 });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${out}/${id}-${w}x${h}.png` });
    console.log('saved', `${out}/${id}-${w}x${h}.png`);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
