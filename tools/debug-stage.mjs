// Developer aid: open one stage jump in the built dist-stage/ and print console messages and page errors.
// `node tools/debug-stage.mjs <checkpoint-id>` (run `npm run test:stage` first so dist-stage/ exists).
import { resolve } from 'node:path';
import { launch, startServer } from './lib/e2e-harness.mjs';

const id = process.argv[2] ?? 's1-freeze';
const server = await startServer({ dist: resolve('dist-stage') });
const browser = await launch();
try {
  const page = await browser.newPage();
  page.on('console', (m) => console.log(`[console.${m.type()}]`, m.text()));
  page.on('pageerror', (e) => console.log('[pageerror]', e.stack ?? e.message));
  await page.goto(`${server.base}?stage=${encodeURIComponent(id)}`);
  await page.waitForTimeout(6000);
  const frame = page.frames().find((fr) => fr.url().includes('/desktop/'));
  if (frame) console.log('windows:', JSON.stringify(await frame.evaluate(() => window.win98.wm.list().map((w) => [w.appId, w.title])).catch((e) => String(e))), 'errors:', JSON.stringify(await frame.evaluate(() => window.win98.errors).catch(() => null)));
  console.log('applied:', JSON.stringify(await page.evaluate(() => window.__webxorcism?.applied ?? null)));
} finally {
  await browser.close();
  server.close();
}
